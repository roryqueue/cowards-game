//go:build localworkshop

package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// No deployment credentials or counted tables are used by this build.
type localEvent struct {
	Visibility string          `json:"visibility"`
	Orders     string          `json:"orderContract"`
	ID         string          `json:"id"`
	Name       string          `json:"name"`
	Arena      string          `json:"arena"`
	Capacity   int             `json:"capacity"`
	Players    []localSeat     `json:"players"`
	Matches    []localGame     `json:"matches"`
	Standings  []localStanding `json:"standings"`
}
type localSeat struct {
	Handle     string `json:"handle"`
	Language   string `json:"language"`
	Revision   string `json:"-"`
	SpriteName string `json:"spriteName"`
}
type localGame struct {
	ID      string `json:"id"`
	Bottom  string `json:"bottom"`
	Top     string `json:"top"`
	First   string `json:"first"`
	Status  string `json:"status"`
	Winner  string `json:"winner"`
	Attempt int    `json:"attempt"`
}
type localStanding struct {
	Handle string `json:"handle"`
	Points int    `json:"points"`
	Wins   int    `json:"wins"`
	Draws  int    `json:"draws"`
	Losses int    `json:"losses"`
}
type localEntryRequest struct {
	Action   string `json:"action"`
	ID       string `json:"id"`
	Name     string `json:"name"`
	Arena    string `json:"arena"`
	Capacity int    `json:"capacity"`
	Revision string `json:"revision"`
	SpriteID string `json:"spriteId"`
}

var errQueueFull = errors.New("local queue limit reached")
var errLocalEntry = errors.New("invalid or closed competition entry")

func (w *localWorkshop) registerCompetitions(mux *http.ServeMux) {
	auth := &LiveServer{pool: w.pool, now: time.Now}
	mux.HandleFunc("GET /internal/workshop/matches/{matchId}/seats", func(rw http.ResponseWriter, r *http.Request) {
		var eventID, bottom, top string
		err := w.pool.QueryRow(r.Context(), `select d.event_id::text,ub.handle,ut.handle
  from local_workshop_matches m join local_duels d on m.match_set_id=d.set_id
  join local_entries b on b.event_id=d.event_id and b.revision_id=m.bottom_strategy_revision_id
  join local_entries t on t.event_id=d.event_id and t.revision_id=m.top_strategy_revision_id
  join users ub on b.user_id=ub.id join users ut on t.user_id=ut.id
  where m.id=$1 and m.status='complete'`, r.PathValue("matchId")).Scan(&eventID, &bottom, &top)
		localReply(rw, err, map[string]string{"id": eventID, "bottom": bottom, "top": top})
	})
	mux.HandleFunc("GET /internal/workshop/competitions", func(rw http.ResponseWriter, r *http.Request) {
		list, err := w.competitions(r.Context(), r.URL.Query().Get("id"))
		localReply(rw, err, list)
	})
	mux.HandleFunc("POST /internal/workshop/competitions", func(rw http.ResponseWriter, r *http.Request) {
		user, err := auth.requireUser(rw, r)
		if err != nil || user == nil {
			return
		}
		var req localEntryRequest
		r.Body = http.MaxBytesReader(rw, r.Body, 4096)
		if !decodeBody(rw, r, &req) {
			return
		}
		id, err := w.enterLocal(r.Context(), user.ID, req)
		if errors.Is(err, errQueueFull) {
			http.Error(rw, "Wait for Matches to finish and try again.", 429)
			return
		}
		if errors.Is(err, errLocalEntry) {
			http.Error(rw, "Check your revision, available seats and competition status.", 409)
			return
		}
		localReply(rw, err, map[string]string{"id": id})
	})
}

func localGeometry(id string) map[string]any {
	catalog, ok := arenaSetAuthorityV137CandidateBySemanticAuthorityKey(currentSemanticAuthorityGenerated().SemanticAuthorityKey)
	if ok {
		for _, arena := range catalog.Arenas {
			if arena.ID == id && arena.Schedulable && arena.Status == "active" {
				full := candidateArenaConfigV119(arena)
				return map[string]any{"id": id, "name": arena.Name, "initialBounds": full["initialBounds"], "terrainStones": full["terrainStones"]}
			}
		}
	}
	return nil
}

func (w *localWorkshop) enterLocal(ctx context.Context, owner string, req localEntryRequest) (string, error) {
	tx, err := w.pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	// The practice writer takes this same transaction lock. Roll back the
	// entire entry, including all pairs, if the room would exceed capacity.
	if _, err = tx.Exec(ctx, "select pg_advisory_xact_lock(hashtext('cowards-game:local-queue-admission'))"); err != nil {
		return "", err
	}
	id := req.ID
	var capacity int
	var arena string
	if req.Action == "create" {
		req.Name = strings.TrimSpace(req.Name)
		if req.Name == "" || utf8.RuneCountInString(req.Name) > 60 || req.Capacity < 2 || req.Capacity > 6 || localGeometry(req.Arena) == nil {
			return "", errLocalEntry
		}
		err = tx.QueryRow(ctx, `insert into local_competitions(name,arena_id,capacity) values ($1,$2,$3) returning id::text,capacity,arena_id`, req.Name, req.Arena, req.Capacity).Scan(&id, &capacity, &arena)
	} else if req.Action == "join" || req.Action == "retry" {
		// Serialize the last two entrants. Only the transaction filling the last
		// seat can create the matrix, and no partial matrix is visible to the poller.
		err = tx.QueryRow(ctx, `select capacity,arena_id from local_competitions where rules_version='cowards-rules-v4.0.0' and id::text=$1 for update`, id).Scan(&capacity, &arena)
	} else {
		return "", errLocalEntry
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errLocalEntry
	}
	if err != nil {
		return "", err
	}
	var count int
	var joined bool
	if err = tx.QueryRow(ctx, `select count(*), count(*) filter(where user_id=$2)>0 from local_entries where event_id=$1`, id, owner).Scan(&count, &joined); err != nil {
		return "", err
	}
	if req.Action == "retry" {
		if !joined || count != capacity {
			return "", errLocalEntry
		}
		err = retryLocal(ctx, tx, id, arena)
	} else {
		if joined || count >= capacity {
			return "", errLocalEntry
		}
		count++
		tag, e := tx.Exec(ctx, `insert into local_entries(event_id,seat,user_id,revision_id,sprite)
    select $1,$2,s.owner_user_id,r.id,local_sprite_choice($4,$7) from strategy_revisions r join strategies s on s.id=r.strategy_id
    where r.id=$3 and s.owner_user_id=$4 and s.id=$5 and r.locked_at is not null
    and r.metadata->'tags' @> '["local-practice"]'::jsonb and r.validation->>'valid'='true'
    and r.runtime#>>'{language,id}' in ('typescript','python','rust','zig')
    and r.runtime->>'abiVersion'=$6 and local_sprite_choice($4,$7) is not null
    and not exists (select 1 from local_entries x where x.event_id=$1
      and ((position(':structured-v1:' in x.revision_id)>0) <> (position(':structured-v1:' in r.id)>0)
        or (position(':stone-cover-v1:' in x.revision_id)>0) <> (position(':stone-cover-v1:' in r.id)>0)
        or (position(':full-cover-v1:' in x.revision_id)>0) <> (position(':full-cover-v1:' in r.id)>0)))`, id, count, req.Revision, owner, practiceStrategy(owner), currentSemanticAuthorityGenerated().RuntimeABI, req.SpriteID)
		if e != nil {
			return "", e
		}
		if tag.RowsAffected() != 1 {
			return "", errLocalEntry
		}
		if count == capacity {
			for a := 1; a < capacity; a++ {
				for b := a + 1; b <= capacity; b++ {
					if err = queueLocalPair(ctx, tx, id, arena, a, b, 1, []int{0, 1, 2, 3}); err != nil {
						return "", err
					}
				}
			}
		}
	}
	if err != nil {
		return "", err
	}
	var full bool
	err = tx.QueryRow(ctx, `with active as (
    select match_set_id from local_workshop_matches where rules_version='cowards-rules-v4.0.0' and status in ('pending','running')
   )
   select (select count(*) from active)>120 or exists (
     select 1 from active m join local_duels d on d.set_id=m.match_set_id
     join local_entries e on e.event_id=d.event_id
     group by e.user_id having count(*)>60
   )`).Scan(&full)
	if err != nil {
		return "", err
	}
	if full {
		return "", errQueueFull
	}
	return id, tx.Commit(ctx)
}

func queueLocalPair(ctx context.Context, tx pgx.Tx, id, arena string, a, b, attempt int, slots []int) error {
	catalog, ok := arenaSetAuthorityV137CandidateBySemanticAuthorityKey(currentSemanticAuthorityGenerated().SemanticAuthorityKey)
	geometry := localGeometry(arena)
	if !ok || len(catalog.ConditionRows) != practiceConditions || geometry == nil {
		return errLocalEntry
	}
	var set, revA, revB string
	err := tx.QueryRow(ctx, `insert into local_duels(event_id,a,b,attempt) values($1,$2,$3,$4)
 returning set_id,(select revision_id from local_entries where event_id=$1 and seat=$2),
 (select revision_id from local_entries where event_id=$1 and seat=$3)`, id, a, b, attempt).Scan(&set, &revA, &revB)
	if err != nil {
		return err
	}
	players := map[string]string{"a": duelPlayerA, "b": duelPlayerB}
	revisions := map[string]string{"a": revA, "b": revB}
	for _, slot := range slots {
		row := catalog.ConditionRows[slot]
		seed := "seed:smoke:001:practice"
		if row.Top == row.InitialInitiative {
			seed += "1"
		}
		_, err = tx.Exec(ctx, `insert into local_workshop_matches(id,match_set_id,slot,seed,arena_variant,bottom_player_id,top_player_id,bottom_strategy_revision_id,top_strategy_revision_id)
  values($1,$2,$3,$4,$5,$6,$7,$8,$9)`, fmt.Sprintf("match:%s:%d", set, slot), set, slot, seed, geometry, players[row.Bottom], players[row.Top], revisions[row.Bottom], revisions[row.Top])
		if err != nil {
			return err
		}
	}
	return nil
}

const currentLocalMatches = `select distinct on (a,b,slot) a,b,slot,attempt,m.id,m.seed,m.arena_variant,m.bottom_player_id,m.top_player_id,
 m.bottom_strategy_revision_id,m.top_strategy_revision_id,m.status,m.outcome
 from local_duels d join local_workshop_matches m on m.match_set_id=d.set_id
 where event_id=$1 order by a,b,slot,attempt desc`

func retryLocal(ctx context.Context, tx pgx.Tx, id, arena string) error {
	type retry struct {
		A, B, Attempt int
		Slots         []int
	}
	rows, err := tx.Query(ctx, `with latest as (`+currentLocalMatches+`)
 select a,b,max(attempt)+1,array_agg(slot) filter(where status='failed_system')
 from latest group by a,b having bool_or(status='failed_system')`, id)
	if err != nil {
		return err
	}
	retries, err := pgx.CollectRows(rows, pgx.RowToStructByPos[retry])
	if err != nil {
		return err
	}
	if len(retries) == 0 {
		return errLocalEntry
	}
	for _, item := range retries {
		if err = queueLocalPair(ctx, tx, id, arena, item.A, item.B, item.Attempt, item.Slots); err != nil {
			return err
		}
	}
	return nil
}

// Read seats and Matches under one snapshot so entry and recovery cannot race
// the standings. Never return internal user IDs, revision IDs or raw outcomes.
func (w *localWorkshop) competitions(ctx context.Context, id string) ([]localEvent, error) {
	tx, err := w.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	rows, err := tx.Query(ctx, `select id::text,name,arena_id,capacity from local_competitions
 where rules_version='cowards-rules-v4.0.0' and ($1='' or id::text=$1) order by created_at desc limit 40`, id)
	if err != nil {
		return nil, err
	}
	events, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (localEvent, error) {
		var e localEvent
		err := row.Scan(&e.ID, &e.Name, &e.Arena, &e.Capacity)
		return e, err
	})
	if err != nil {
		return nil, err
	}
	if id != "" && len(events) == 0 {
		return nil, pgx.ErrNoRows
	}
	for i := range events {
		e := &events[i]
		rows, err = tx.Query(ctx, `select u.handle,r.runtime#>>'{language,id}',r.id,coalesce(x.sprite#>>'{set,name}',x.sprite->>'name')
   from local_entries x join users u on x.user_id=u.id
   join strategy_revisions r on r.id=x.revision_id
   join strategies s on r.strategy_id=s.id and s.owner_user_id=x.user_id
   where x.event_id=$1 order by x.seat`, e.ID)
		if err != nil {
			return nil, err
		}
		e.Players, err = pgx.CollectRows(rows, pgx.RowToStructByPos[localSeat])
		if err != nil {
			return nil, err
		}
		if len(e.Players) > 0 {
			e.Orders = localOrders(e.Players[0].Revision)
			e.Visibility = localVisibility(e.Players[0].Revision)
		}
		if len(e.Players) == e.Capacity {
			if err = e.results(ctx, tx); err != nil {
				return nil, err
			}
		}
	}
	return events, tx.Commit(ctx)
}

func (e *localEvent) results(ctx context.Context, tx pgx.Tx) error {
	rows, err := tx.Query(ctx, `select a,b,slot,attempt,id,seed,arena_variant,bottom_player_id,top_player_id,
  bottom_strategy_revision_id,top_strategy_revision_id,status,coalesce(outcome->>'type',''),coalesce(outcome->>'winnerPlayerId','')
  from (`+currentLocalMatches+`) current_slots order by a,b,slot`, e.ID)
	if err != nil {
		return err
	}
	defer rows.Close()
	var scores []matchScoreInput
	invalid := errors.New("invalid exhibition matrix")
	for rows.Next() {
		var a, b, slot int
		var game localGame
		var m runtimeServiceMatch
		var outcome, winner string
		if err = rows.Scan(&a, &b, &slot, &game.Attempt, &m.MatchID, &m.Seed, &m.ArenaVariant, &m.BottomPlayerID, &m.TopPlayerID, &m.BottomStrategyRevisionID, &m.TopStrategyRevisionID, &game.Status, &outcome, &winner); err != nil {
			return err
		}
		if a < 1 || a >= b || b > len(e.Players) || slot != len(scores)%practiceConditions || !duelMatchID.MatchString(m.MatchID) || !validPracticeMatch(m) || stringValue(m.ArenaVariant, "id") != e.Arena {
			return invalid
		}
		sides := map[string]localSeat{duelPlayerA: e.Players[a-1], duelPlayerB: e.Players[b-1]}
		bottom, top := sides[m.BottomPlayerID], sides[m.TopPlayerID]
		if bottom.Revision != m.BottomStrategyRevisionID || top.Revision != m.TopStrategyRevisionID {
			return invalid
		}
		game.ID = m.MatchID
		game.Bottom, game.Top, game.First = bottom.Handle, top.Handle, sides[practiceInitialPlayer(m)].Handle
		score := matchScoreInput{MatchID: m.MatchID, Status: game.Status, BottomStrategyRevisionID: bottom.Revision, TopStrategyRevisionID: top.Revision}
		if game.Status == matchStatusComplete {
			switch outcome {
			case "WIN":
				seat, ok := sides[winner]
				if !ok {
					return invalid
				}
				game.Winner = seat.Handle
				score.WinnerStrategyRevisionID = &seat.Revision
			case "DRAW":
				if winner != "" {
					return invalid
				}
			default:
				return invalid
			}
		}
		e.Matches = append(e.Matches, game)
		scores = append(scores, score)
	}
	if err = rows.Err(); err != nil {
		return err
	}
	if len(scores) != practiceConditions*e.Capacity*(e.Capacity-1)/2 {
		return invalid
	}
	result := scoreMatchSet(scores)
	if result.Complete && !result.Degraded {
		for _, rank := range result.Rankings {
			for _, p := range e.Players {
				if rank.StrategyRevisionID == p.Revision {
					e.Standings = append(e.Standings, localStanding{p.Handle, rank.Points, rank.Wins, rank.Draws, rank.Losses})
				}
			}
		}
	}
	return nil
}
