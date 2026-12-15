//go:build localworkshop

package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"sync"
	"testing"
)

func setupCompetition(t *testing.T) *localWorkshop {
	t.Helper()
	ctx := t.Context()
	w, _ := setupPracticeQueue(t)
	for i := 1; i <= 3; i++ {
		owner := fmt.Sprintf("user:p%d", i)
		strategy := practiceStrategy(owner)
		if _, err := w.pool.Exec(ctx, `insert into users(id,handle,display_name) values ($1,$2,'Test')`, owner, fmt.Sprintf("player%d", i)); err != nil {
			t.Fatal(err)
		}
		if _, err := w.pool.Exec(ctx, `insert into strategies(id,owner_user_id,name) values ($1,$2,'Test')`, strategy, owner); err != nil {
			t.Fatal(err)
		}
		if _, err := w.pool.Exec(ctx, `insert into strategy_revisions(id,strategy_id,source,source_hash,source_bytes,runtime,engine_compatibility,validation,metadata,locked_at)
  select $1,$2,source,source_hash,source_bytes,runtime,engine_compatibility,validation,metadata,now() from strategy_revisions where strategy_id='strategy:local-workshop'`, fmt.Sprintf("rev%d", i), strategy); err != nil {
			t.Fatal(err)
		}
	}
	return w
}

func TestLocalWorkshopRoomQuota(t *testing.T) {
	ctx := t.Context()
	w := setupCompetition(t)
	for room := 1; room <= 6; room++ {
		id, err := w.enterLocal(ctx, "user:p1", localEntryRequest{Action: "create", Name: "Cup", Arena: "arena:smoke:v1", Capacity: 3, Revision: "rev1"})
		if err != nil {
			t.Fatal(err)
		}
		for _, seat := range []int{2, 3} {
			_, err = w.enterLocal(ctx, fmt.Sprintf("user:p%d", seat), localEntryRequest{Action: "join", ID: id, Revision: fmt.Sprintf("rev%d", seat)})
			if room == 6 && seat == 3 {
				if !errors.Is(err, errQueueFull) {
					t.Fatalf("expected a full queue, got %v", err)
				}
				var seats, matches int
				if err = w.pool.QueryRow(ctx, "select (select count(*) from local_entries where event_id=$1),(select count(*) from local_workshop_matches)", id).Scan(&seats, &matches); err != nil || seats != 2 || matches != 60 {
					t.Fatalf("partial admission: %d seats, %d Matches, %v", seats, matches, err)
				}
			} else if err != nil {
				t.Fatal(err)
			}
		}
	}
}

func TestLocalWorkshopCompetition(t *testing.T) {
	ctx := t.Context()
	w := setupCompetition(t)
	req := localEntryRequest{Action: "create", Name: "Cup", Arena: "arena:standard-cross:v1", Capacity: 3, Revision: "rev2"}
	if _, err := w.enterLocal(ctx, "user:p1", req); !errors.Is(err, errLocalEntry) {
		t.Fatalf("other player's revision: %v", err)
	}
	req.Revision = "rev1"
	id, err := w.enterLocal(ctx, "user:p1", req)
	if err != nil {
		t.Fatal(err)
	}
	read := func() localEvent {
		t.Helper()
		list, err := w.competitions(ctx, "")
		if err != nil || len(list) != 1 || list[0].ID != id {
			t.Fatalf("events: %+v %v", list, err)
		}
		return list[0]
	}
	if e := read(); len(e.Matches) != 0 || len(e.Players) != 1 {
		t.Fatal("early schedule")
	}
	var wg sync.WaitGroup
	for _, i := range []int{2, 2, 3} {
		wg.Go(func() {
			_, err := w.enterLocal(ctx, fmt.Sprintf("user:p%d", i), localEntryRequest{Action: "join", ID: id, Revision: fmt.Sprintf("rev%d", i)})
			if err != nil && !errors.Is(err, errLocalEntry) {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	e := read()
	if len(e.Matches) != 12 || len(e.Standings) > 0 {
		t.Fatal("expected exactly 12 pending Matches")
	}
	for i, m := range e.Matches {
		if m.Status != "pending" || m.Attempt != 1 || m.Bottom == m.Top || m.First == "" {
			t.Fatal("invalid condition", i, m)
		}
	}
	// Simulate bookkeeping after a worker exits with a claim. A replacement
	// must preserve all eleven unaffected recordings.
	if _, err = w.pool.Exec(ctx, `update local_workshop_matches set status='running',claimed_at=now()-interval '6 minutes';
 update local_workshop_matches set status='complete',finished_at=now(),chronicle='{"snapshots":[{"outcome":{"type":"DRAW"}}]}' where id<>(select min(id) from local_workshop_matches)`); err != nil {
		t.Fatal(err)
	}
	if _, err = w.runOnce(ctx, nil); err != nil {
		t.Fatal(err)
	}
	if len(read().Standings) != 0 {
		t.Fatal("partial standings")
	}
	retry := localEntryRequest{Action: "retry", ID: id}
	if _, err = w.enterLocal(ctx, "user:local", retry); !errors.Is(err, errLocalEntry) {
		t.Fatal("spectator retry")
	}
	if _, err = w.enterLocal(ctx, "user:p2", retry); err != nil {
		t.Fatal(err)
	}
	if _, err = w.enterLocal(ctx, "user:p2", retry); !errors.Is(err, errLocalEntry) {
		t.Fatal("duplicate retry")
	}
	if _, err = w.pool.Exec(ctx, `update local_workshop_matches set status='running',claimed_at=now() where status='pending';
 update local_workshop_matches set status='complete',finished_at=now(),chronicle='{"snapshots":[{"outcome":{"type":"WIN","winnerPlayerId":"player:duel:a"}}]}' where status='running'`); err != nil {
		t.Fatal(err)
	}
	e = read()
	if len(e.Matches) != 12 || len(e.Standings) != 3 || e.Standings[0].Points != 10 || e.Standings[1].Points != 8 || e.Standings[2].Points != 7 {
		t.Fatal("incorrect standings", e.Standings)
	}
}

func TestLocalWorkshopTerrain(t *testing.T) {
	in, result := localPracticeExample()
	m := in.Match
	raw, err := json.Marshal(localGeometry("arena:standard-cross:v1"))
	if err != nil {
		t.Fatal(err)
	}
	m.ArenaVariant = jsonMap(raw)
	board := mapValue(sliceValue(result.Chronicle, "snapshots")[0].(map[string]any), "board")
	board["terrainStones"] = []any{map[string]any{"x": 2, "y": 3}, map[string]any{"x": 3, "y": 2}, map[string]any{"x": 3, "y": 4}, map[string]any{"x": 4, "y": 3}}
	if !validPracticeMatch(m) || !validPracticeBoard(m, board, true) {
		t.Fatal("canonical geometry rejected")
	}
	board["terrainStones"] = []any{}
	if validPracticeBoard(m, board, true) {
		t.Fatal("missing terrain accepted")
	}
}

func TestLocalWorkshopAccountEligibility(t *testing.T) {
	for _, lang := range []string{"typescript", "python", "rust", "zig"} {
		runtime := map[string]any{"abiVersion": selectedStrategyRuntimeABIVersion(), "language": map[string]any{"id": lang}}
		meta := map[string]any{"tags": []any{"local-practice"}}
		info := runtimeSemanticsForRevision(runtime, meta, "", 0)
		if info["countedPlayEligible"] != false || info["countedPlayLabel"] != "Not counted" || runtimeAllowsCountedPlay(runtime, meta, "", 0) || runtimeAllowsNonCountedExhibition(runtime, meta, "", 0) {
			t.Fatal(lang, "local revision escaped local execution")
		}
	}
}

func TestLocalWorkshopRoomContract(t *testing.T) {
	ctx := t.Context()
	w := setupCompetition(t)
	for i := 1; i <= 2; i++ {
		if _, err := w.pool.Exec(ctx, `insert into strategy_revisions(id,strategy_id,source,source_hash,source_bytes,runtime,engine_compatibility,validation,metadata,locked_at)
 select $1,strategy_id,source,source_hash,source_bytes,runtime,engine_compatibility,validation,metadata,now() from strategy_revisions where id=$2`, fmt.Sprintf("revision:structured-v1:%d", i), fmt.Sprintf("rev%d", i)); err != nil {
			t.Fatal(err)
		}
	}
	id, err := w.enterLocal(ctx, "user:p1", localEntryRequest{Action: "create", Name: "Orders", Arena: "arena:smoke:v1", Capacity: 2, Revision: "revision:structured-v1:1"})
	if err != nil {
		t.Fatal(err)
	}
	join := localEntryRequest{Action: "join", ID: id, Revision: "rev2"}
	if _, err = w.enterLocal(ctx, "user:p2", join); !errors.Is(err, errLocalEntry) {
		t.Fatalf("mixed entry: %v", err)
	}
	events, err := w.competitions(ctx, id)
	if err != nil || len(events) != 1 || events[0].Orders != "structured-v1" || len(events[0].Players) != 1 || len(events[0].Matches) != 0 {
		t.Fatal("mixed entry changed the room", events, err)
	}
	for _, mode := range []string{"stone-cover-v1", "full-cover-v1"} {
		join.Revision = "revision:structured-v1:" + mode + ":2"
		if _, err := w.pool.Exec(ctx, `insert into strategy_revisions(id,strategy_id,source,source_hash,source_bytes,runtime,engine_compatibility,validation,metadata,locked_at)
 select $1,strategy_id,source,source_hash,source_bytes,runtime,engine_compatibility,validation,metadata,now() from strategy_revisions where id='rev2'`, join.Revision); err != nil {
			t.Fatal(err)
		}
		if _, err = w.enterLocal(ctx, "user:p2", join); !errors.Is(err, errLocalEntry) {
			t.Fatalf("mixed visibility: %v", err)
		}
	}
	join.Revision = "revision:structured-v1:2"
	if _, err = w.enterLocal(ctx, "user:p2", join); err != nil {
		t.Fatal(err)
	}
	events, err = w.competitions(ctx, id)
	if err != nil || len(events[0].Matches) != 4 {
		t.Fatal("missing structured exhibition", err)
	}
}

func TestLocalSpriteEntry(t *testing.T) {
	ctx := t.Context()
	w := setupCompetition(t)
	var sprite string
	if err := w.pool.QueryRow(ctx, `insert into local_sprite_sets(owner_id,art) values ('user:p1','{"name":"Owls"}') returning id::text`).Scan(&sprite); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(ctx, `insert into local_sprite_defaults values ('user:p1',$1)`, sprite); err != nil {
		t.Fatal(err)
	}
	id, err := w.enterLocal(ctx, "user:p1", localEntryRequest{Action: "create", Name: "Rivals", Capacity: 2, Arena: "arena:smoke:v1", Revision: "rev1"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = w.pool.Exec(ctx, `update local_sprite_defaults set sprite_id='fox' where owner_id='user:p1'`); err != nil {
		t.Fatal(err)
	}
	join := localEntryRequest{Action: "join", ID: id, Revision: "rev2", SpriteID: sprite}
	if _, err = w.enterLocal(ctx, "user:p2", join); !errors.Is(err, errLocalEntry) {
		t.Fatalf("foreign art: %v", err)
	}
	join.SpriteID = "rook"
	if _, err = w.enterLocal(ctx, "user:p2", join); err != nil {
		t.Fatal(err)
	}
	rooms, err := w.competitions(ctx, id)
	if err != nil || len(rooms) != 1 || len(rooms[0].Players) != 2 || rooms[0].Players[0].SpriteName != "Owls" || rooms[0].Players[1].SpriteName != "Rook" {
		t.Fatalf("expected frozen choices, got %+v %v", rooms, err)
	}
}
