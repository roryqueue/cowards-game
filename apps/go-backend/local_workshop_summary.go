//go:build localworkshop

package main

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/jackc/pgx/v5"
)

func practiceStrategy(owner string) string {
	if owner == "user:local" {
		return "strategy:local-workshop"
	}
	return "strategy:workshop:" + owner
}

type practiceSeriesRef struct {
	MatchSetID     string `json:"matchSetId"`
	RevisionID     string `json:"revisionId"`
	ArenaVariantID string `json:"arenaVariantId"`
}

func (w *localWorkshop) recentPracticeSeries(ctx context.Context, owner string) ([]practiceSeriesRef, error) {
	// Each series or rematch has exactly one slot zero, with the local revision at bottom.
	rows, err := w.pool.Query(ctx, `select match_set_id, bottom_strategy_revision_id, arena_variant->>'id'
        from local_workshop_matches
        where rules_version='cowards-rules-v4.0.0' and slot=0 and match_set_id ~ $1
        and bottom_strategy_revision_id in (select id from strategy_revisions where strategy_id=$2)
        order by created_at desc,match_set_id desc limit 12`, practiceBatchID.String(), practiceStrategy(owner))
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[practiceSeriesRef])
}

type practiceMatchSummary struct {
	MatchID        string          `json:"matchId"`
	Status         string          `json:"status"`
	BottomPlayerID string          `json:"bottomPlayerId"`
	TopPlayerID    string          `json:"topPlayerId"`
	HasReplay      bool            `json:"hasReplay"`
	Outcome        json.RawMessage `json:"outcome,omitempty"`
	Review         *practiceReview `json:"review,omitempty"`
}

type soloPractice struct {
	Seed string `json:"seed"`
	practiceSeriesRef
	OpponentRevisionID string               `json:"opponentRevisionId,omitempty"`
	Match              practiceMatchSummary `json:"match"`
}

func (w *localWorkshop) recentSolo(ctx context.Context, owner string) ([]soloPractice, error) {
	rows, err := w.pool.Query(ctx, `select match_set_id,
        case when bottom_player_id=$2 then bottom_strategy_revision_id else top_strategy_revision_id end,arena_variant->>'id',
        id,status,bottom_player_id,top_player_id,chronicle is not null,outcome,
        case when bottom_player_id=$2 then top_strategy_revision_id else bottom_strategy_revision_id end, seed
        from local_workshop_matches where rules_version='cowards-rules-v4.0.0' and id ~ $1 and $2 in (bottom_player_id,top_player_id)
        and (case when bottom_player_id=$2 then bottom_strategy_revision_id else top_strategy_revision_id end) in (select id from strategy_revisions where strategy_id=$3)
        order by created_at desc,match_set_id desc limit 12`, practiceSingleMatchID.String(), practicePlayer, practiceStrategy(owner))
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (soloPractice, error) {
		var run soloPractice
		m := &run.Match
		err := row.Scan(&run.MatchSetID, &run.RevisionID, &run.ArenaVariantID, &m.MatchID, &m.Status, &m.BottomPlayerID, &m.TopPlayerID, &m.HasReplay, &m.Outcome, &run.OpponentRevisionID, &run.Seed)
		return run, err
	})
}

type practiceTestSummary struct {
	Seed                string                 `json:"seed,omitempty"`
	ArenaVariantID      string                 `json:"arenaVariantId"`
	Matches             []practiceMatchSummary `json:"matches"`
	RevisionID          string                 `json:"revisionId,omitempty"`
	OpponentRevisionID  string                 `json:"opponentRevisionId,omitempty"`
	OpponentRevisionIDs []string               `json:"opponentRevisionIds,omitempty"`
}

func (w *localWorkshop) practiceSummary(ctx context.Context, id, owner string) (*practiceTestSummary, error) {
	batch := practiceBatchID.FindStringSubmatch(id)
	if batch == nil && !practiceSingleMatchID.MatchString("match:"+id+":0") {
		return nil, pgx.ErrNoRows
	}
	// The stored outcome comes from the verified TERMINAL snapshot. Never
	// fetch entire Chronicles (or any Strategy source) on a status poll.
	// Older series did not record voluntary STONE. Derive just the two
	// missing numbers inside PostgreSQL without rewriting completed rows.
	rows, err := w.pool.Query(ctx, `select id,status,bottom_player_id,top_player_id,chronicle is not null,outcome,
            case when review is null or review ? 'chosenStone' then review
            else review || (
              select jsonb_build_object('chosenStone',count(*),
                'firstSequence',coalesce(least(nullif((review->>'firstSequence')::int,0),min(i)-1),0))
              from jsonb_array_elements(chronicle->'events') with ordinality as events(e,i)
              where e->>'type'='SOLDIER_STONED' and e#>>'{payload,reason}'='TURN_TO_STONE'
                and e#>>'{payload,soldierId}' in (
                  select s->>'id' from jsonb_array_elements(chronicle#>'{snapshots,0,board,soldiers}') s
                  where s->>'ownerPlayerId'=$2
                )
            ) end,
            bottom_strategy_revision_id,top_strategy_revision_id,seed,arena_variant->>'id'
        from local_workshop_matches where rules_version='cowards-rules-v4.0.0' and match_set_id=$1 and
         (case when bottom_player_id=$2 then bottom_strategy_revision_id else top_strategy_revision_id end)
          in (select id from strategy_revisions where strategy_id=$3)
        order by slot`, id, practicePlayer, practiceStrategy(owner))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var summary practiceTestSummary
	for rows.Next() {
		var match practiceMatchSummary
		var local, opponent, seed, arena string
		if err := rows.Scan(&match.MatchID, &match.Status, &match.BottomPlayerID, &match.TopPlayerID, &match.HasReplay, &match.Outcome, &match.Review, &local, &opponent, &seed, &arena); err != nil {
			return nil, err
		}
		if len(summary.Matches) == 0 {
			summary.ArenaVariantID = arena
		}
		if arena != summary.ArenaVariantID {
			return nil, errors.New("mixed practice arenas")
		}
		if practiceInitialPlayer(runtimeServiceMatch{MatchID: match.MatchID, Seed: seed, BottomPlayerID: match.BottomPlayerID, TopPlayerID: match.TopPlayerID}) == "" {
			return nil, errors.New("invalid practice condition")
		}
		if match.TopPlayerID == practicePlayer {
			local, opponent = opponent, local
		}
		if batch == nil {
			summary.Seed, summary.RevisionID, summary.OpponentRevisionID = seed, local, opponent
		} else {
			slot := len(summary.Matches)
			if slot == 0 {
				summary.RevisionID = local
			}
			if summary.RevisionID != local || (slot%practiceConditions != 0 && summary.OpponentRevisionIDs[slot-1] != opponent) {
				return nil, errors.New("inconsistent practice revisions")
			}
			summary.OpponentRevisionIDs = append(summary.OpponentRevisionIDs, opponent)
		}
		summary.Matches = append(summary.Matches, match)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(summary.Matches) == 0 {
		return nil, pgx.ErrNoRows
	}
	if batch != nil && len(summary.Matches) != practiceBatchSize(batch[1]) {
		return nil, errors.New("incomplete practice series")
	}
	return &summary, nil
}

type practiceReview struct {
	Backstabs     int `json:"backstabs"`
	Falls         int `json:"falls"`
	NoAdvance     int `json:"noAdvance"`
	ChosenStone   int `json:"chosenStone"`
	Violations    int `json:"violations"`
	FirstSequence int `json:"firstSequence"`
}

// Review a validated Chronicle once at completion. Count events, not
// distinct casualties (a STONE Soldier can also fall in a later contraction).
// No private event, Strategy memory or objective data enters the summary.
func reviewPractice(chronicle map[string]any) *practiceReview {
	start := sliceValue(chronicle, "snapshots")[0].(map[string]any)
	local := map[string]bool{}
	for _, row := range sliceValue(mapValue(start, "board"), "soldiers") {
		soldier := row.(map[string]any)
		local[stringValue(soldier, "id")] = stringValue(soldier, "ownerPlayerId") == practicePlayer
	}
	review := &practiceReview{}
	for sequence, row := range sliceValue(chronicle, "events") {
		event := row.(map[string]any)
		payload := mapValue(event, "payload")
		owned := local[stringValue(payload, "soldierId")]
		switch stringValue(event, "type") {
		case "RUNTIME_VIOLATION":
			if stringValue(payload, "playerId") != practicePlayer && !(owned && stringValue(payload, "ownerPlayerId") == practicePlayer) {
				continue
			}
			review.Violations++
		case "SOLDIER_FELL":
			if !owned {
				continue
			}
			if stringValue(payload, "reason") == "NO_ADVANCE" {
				review.NoAdvance++
			} else {
				review.Falls++
			}
		case "SOLDIER_STONED":
			if !owned {
				continue
			}
			switch stringValue(payload, "reason") {
			case "BACKSTAB":
				review.Backstabs++
			case "TURN_TO_STONE":
				review.ChosenStone++
			case "NO_ADVANCE":
				review.NoAdvance++
			default:
				continue
			}
		default:
			continue
		}
		if review.FirstSequence == 0 {
			review.FirstSequence = sequence
		}
	}
	return review
}
