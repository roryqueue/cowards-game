//go:build localworkshop

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

func TestLocalWorkshopConfiguration(t *testing.T) {
	t.Setenv("COWARDS_LOCAL_WORKSHOP", "1")
	t.Setenv("NODE_ENV", "development")
	t.Setenv("COWARDS_GO_BACKEND_ADDR", "127.0.0.1:8087")
	t.Setenv("COWARDS_GO_BACKEND_DATA_MODE", "local-workshop")
	t.Setenv("COWARDS_GO_BACKEND_INTERNAL_TOKEN", strings.Repeat("a", 32))
	t.Setenv("COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN", strings.Repeat("b", 32))
	t.Setenv("COWARDS_RUNTIME_SERVICE_URL", "http://127.0.0.1:3107")
	t.Setenv("DATABASE_URL", "postgresql://127.0.0.1/cowards_workshop_test")
	for _, tc := range []struct{ key, value string }{
		{"COWARDS_LOCAL_WORKSHOP", ""},
		{"COWARDS_LOCAL_MATCH_SLOTS", "3"},
		{"NODE_ENV", "production"},
		{"COWARDS_GO_BACKEND_ADDR", "0.0.0.0:8087"},
		{"COWARDS_GO_BACKEND_DATA_MODE", "live"},
		{"COWARDS_GO_BACKEND_INTERNAL_TOKEN", ""},
		{"COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN", strings.Repeat("a", 32)},
		{"COWARDS_RUNTIME_SERVICE_URL", "http://127.0.0.1@example.com:3107"},
		{"DATABASE_URL", "postgresql://127.0.0.1/cowards_game"},
		{"DATABASE_URL", "postgresql://127.0.0.1/cowards_workshop?host=example.com"},
	} {
		t.Run(tc.key, func(t *testing.T) {
			t.Setenv(tc.key, tc.value)
			_, err := newLocalWorkshop(t.Context())
			if err == nil || !strings.HasPrefix(err.Error(), "local workshop requires") {
				t.Fatalf("configuration was not rejected before database access: %v", err)
			}
		})
	}
}

func TestLocalWorkshopInternalOnly(t *testing.T) {
	w := &localWorkshop{internalToken: strings.Repeat("a", 32)}
	handler := w.routes()
	for _, tc := range []struct {
		method, path, token string
		status              int
	}{
		{"GET", "/health", "", 200},
		{"GET", "/internal/workshop/matches/m/chronicle", "", 403},
		{"GET", "/internal/workshop/tests/set", "invalid", 403},
		{"GET", "/internal/workshop/series", "", 403},
		{"POST", "/internal/match-jobs/run-once", "", 403},
		{"POST", "/internal/match-jobs/run-once", w.internalToken, 400},
		{"GET", "/matches/m/replay", w.internalToken, 404},
	} {
		r := httptest.NewRequest(tc.method, tc.path, nil)
		r.Header.Set("X-Cowards-Internal-Token", tc.token)
		rw := httptest.NewRecorder()
		handler.ServeHTTP(rw, r)
		if rw.Code != tc.status || rw.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("%s %s: %d, want %d", tc.method, tc.path, rw.Code, tc.status)
		}
	}
}

func localPracticeExample() (practiceRequest, practiceResult) {
	m := runtimeServiceMatch{
		MatchID: "match:match-set:workshop:practice:12345678-1234-1234-1234-123456789abc:0", Seed: "seed:smoke:001:practice",
		BottomPlayerID: "player:workshop-local", TopPlayerID: "player:opponent:cautious",
		BottomStrategyRevisionID: "revision:bottom", TopStrategyRevisionID: "revision:top",
		ArenaVariant: map[string]any{"id": "arena:smoke:v1", "name": "Smoke", "initialBounds": map[string]any{"minX": 0, "maxX": 11, "minY": 0, "maxY": 11}, "terrainStones": []any{}},
	}
	return practiceExampleFor(m, m.BottomPlayerID)
}

func practiceExampleFor(m runtimeServiceMatch, first string) (practiceRequest, practiceResult) {
	input := practiceRequest{ContractVersion: localContract, RequestID: "practice:" + m.MatchID, Match: m}
	var soldiers, visible, players []any
	for _, side := range []struct {
		side, id, revision, facing string
		positions                  []semanticPosition
	}{
		{"bottom", m.BottomPlayerID, m.BottomStrategyRevisionID, "UP", semanticBottomStarts},
		{"top", m.TopPlayerID, m.TopStrategyRevisionID, "DOWN", semanticTopStarts},
	} {
		players = append(players, map[string]any{"id": side.id, "side": side.side, "strategyRevisionId": side.revision, "strategyMemory": map[string]any{}})
		for i, pos := range side.positions {
			s := map[string]any{"id": fmt.Sprintf("%s-soldier-%d", side.side, i+1), "ownerPlayerId": side.id, "facing": side.facing, "status": "ACTIVE", "position": map[string]any{"x": pos.X, "y": pos.Y}, "lastSuccessfulMoveDirection": nil}
			visible = append(visible, maps.Clone(s))
			s["soldierMemory"] = map[string]any{}
			soldiers = append(soldiers, s)
		}
	}
	board := map[string]any{"bounds": m.ArenaVariant["initialBounds"], "soldiers": visible, "terrainStones": []any{}}
	outcome := map[string]any{"type": "DRAW"}
	state := map[string]any{
		"matchId": m.MatchID, "seed": m.Seed, "arenaVariant": m.ArenaVariant, "players": players, "versions": semanticCompatibilityVersions,
		"phase": "COMPLETE", "phaseNumber": 1, "roundNumber": 4, "activationCount": 4, "outcome": outcome,
		"initiativePlayerId": m.TopPlayerID, "initialInitiativePlayerId": first,
		"bounds": board["bounds"], "soldiers": soldiers, "terrainStones": []any{},
	}
	chronicle := map[string]any{
		"schemaVersion": "chronicle-v1.4",
		"reproducibility": map[string]any{
			"matchId": m.MatchID, "seed": m.Seed, "arenaVariantId": m.ArenaVariant["id"], "arenaVariantVersion": semanticCompatibilityVersions["arenaVariant"],
			"strategyRevisionIds": []any{m.BottomStrategyRevisionID, m.TopStrategyRevisionID}, "versions": semanticCompatibilityVersions,
		},
		"events": []any{
			map[string]any{"type": "MATCH_STARTED", "sequence": 0, "payload": map[string]any{"matchId": m.MatchID, "seed": m.Seed}},
			map[string]any{"type": "MATCH_ENDED", "sequence": 1, "payload": outcome},
		},
		"snapshots": []any{
			map[string]any{"kind": "MATCH_START", "sequence": 0, "board": board},
			map[string]any{"kind": "TERMINAL", "sequence": 1, "board": board, "outcome": outcome},
		},
	}
	return input, practiceResult{RequestID: input.RequestID, OK: true, Chronicle: chronicle, FinalState: state}
}

func TestLocalWorkshopReplay(t *testing.T) {
	input, result := localPracticeExample()
	if !validPracticeMatch(input.Match) {
		t.Fatal("expected practice Match")
	}
	raw, err := json.Marshal(result)
	if err != nil {
		t.Fatal(err)
	}
	recording, err := practiceChronicle(&input, raw)
	artifact, _ := json.Marshal(recording)
	if err != nil || strings.Contains(string(artifact), "soldierMemory") {
		t.Fatalf("expected only valid Chronicle: %v", err)
	}
	for _, key := range []string{"request", "player", "revision", "initiative", "snapshot", "reproducibility", "start", "terrain"} {
		t.Run(key, func(t *testing.T) {
			input, result := localPracticeExample()
			first := sliceValue(result.Chronicle, "snapshots")[0].(map[string]any)
			board := mapValue(first, "board")
			switch key {
			case "request":
				result.RequestID = "different"
			case "player":
				input.Match.TopPlayerID = "different"
			case "revision":
				input.Match.BottomStrategyRevisionID = "different"
			case "initiative":
				result.FinalState["initialInitiativePlayerId"] = input.Match.TopPlayerID
			case "snapshot":
				first["board"] = map[string]any{}
			case "reproducibility":
				mapValue(result.Chronicle, "reproducibility")["seed"] = "different"
			case "start":
				mapValue(sliceValue(board, "soldiers")[0].(map[string]any), "position")["x"] = 1
			case "terrain":
				board["terrainStones"] = []any{map[string]any{"x": 12, "y": 0}}
			}
			raw, err := json.Marshal(result)
			if err != nil {
				t.Fatal(err)
			}
			if _, err = practiceChronicle(&input, raw); err == nil {
				t.Fatal("accepted invalid replay")
			}
		})
	}
	wrongInitiative := input.Match
	wrongInitiative.Seed = "seed:smoke:001"
	if validPracticeMatch(wrongInitiative) {
		t.Fatal("accepted mismatched initiative")
	}
	input.Match.ArenaVariant["initialBounds"].(map[string]any)["maxY"] = 10
	if validPracticeMatch(input.Match) {
		t.Fatal("accepted clipped start")
	}
}

func setupPracticeQueue(t *testing.T) (*localWorkshop, runtimeServiceMatch) {
	t.Helper()
	databaseURL := os.Getenv("COWARDS_GO_BACKEND_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set COWARDS_GO_BACKEND_TEST_DATABASE_URL for the isolated queue test")
	}
	ctx := context.Background()
	w := localWorkshop{slots: make(chan struct{}, 1), pool: semanticCurrentIsolatedPool(t, ctx, databaseURL)}
	schema, err := os.ReadFile("../../scripts/local-workshop.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = w.pool.Exec(ctx, string(schema)); err != nil {
		t.Fatal(err)
	}
	if _, err = w.pool.Exec(ctx, `insert into users(id,display_name) values ('user:local','Local');
	insert into strategies(id,owner_user_id,name) values ('strategy:local-workshop','user:local','Workshop')`); err != nil {
		t.Fatal(err)
	}
	input, _ := localPracticeExample()
	m := input.Match
	current := currentSemanticAuthorityGenerated()
	hash := hashStrategySourceForGo("a")
	m.BottomStrategyRevisionID = "strategy-revision:workshop:typescript:" + hash
	if _, err = w.pool.Exec(ctx, `insert into strategy_revisions
	(id,strategy_id,source,source_hash,source_bytes,runtime,engine_compatibility,validation,metadata)
	values($1,'strategy:local-workshop','a',$2,1,$3,$4,$5,'{"tags":["local-practice"]}'),
	('revision:top',null,'b','y',1,'{}','{}','{}','{}')`,
		m.BottomStrategyRevisionID, hash,
		map[string]any{"abiVersion": current.RuntimeABI, "language": map[string]any{"id": "typescript"}},
		map[string]any{"spec": current.Rules, "engine": current.Engine},
		map[string]any{"valid": true, "sourceHash": hash, "sourceBytes": 1}); err != nil {
		t.Fatal(err)
	}
	return &w, m
}

// An interrupted claim and an unlocked revision must both fail without a replay or retry.
func TestLocalWorkshopQueue(t *testing.T) {
	ctx := t.Context()
	w, m := setupPracticeQueue(t)
	var err error
	var revision runtimeServiceStrategyRevision
	load := func() error {
		return w.loadRevision(ctx, m.BottomStrategyRevisionID, "strategy:local-workshop", &revision)
	}
	if load() == nil {
		t.Fatal("accepted an unlocked revision")
	}
	staleID := strings.Replace(m.MatchID, "12345678-", "87654321-", 1)
	for _, id := range []string{staleID, m.MatchID} {
		_, err = w.pool.Exec(ctx, `insert into local_workshop_matches
		(id,match_set_id,seed,arena_variant,bottom_player_id,top_player_id,bottom_strategy_revision_id,top_strategy_revision_id)
		values($1,$2,$3,$4,$5,$6,$7,$8)`, id, strings.TrimSuffix(strings.TrimPrefix(id, "match:"), ":0"), m.Seed, m.ArenaVariant, m.BottomPlayerID, m.TopPlayerID, m.BottomStrategyRevisionID, m.TopStrategyRevisionID)
		if err != nil {
			t.Fatal(err)
		}
	}
	if _, err = w.pool.Exec(ctx, `update local_workshop_matches set status='running',claimed_at=now()-interval '6 minutes' where id=$1`, staleID); err != nil {
		t.Fatal(err)
	}
	if result, err := w.runOnce(ctx, nil); err != nil || result.MatchID != m.MatchID || result.Status != "failed_system" {
		t.Fatalf("unexpected completion: %+v %v", result, err)
	}
	if result, err := w.runOnce(ctx, nil); err != nil || result.Status != "idle" {
		t.Fatalf("unexpected retry: %+v %v", result, err)
	}
	var failed int
	if err := w.pool.QueryRow(ctx, `select count(*) from local_workshop_matches where status='failed_system' and chronicle is null and finished_at is not null`).Scan(&failed); err != nil || failed != 2 {
		t.Fatalf("failed jobs: %d, %v", failed, err)
	}
	if _, err := w.pool.Exec(ctx, `update local_workshop_matches set status='pending',claimed_at=null,finished_at=null`); err == nil {
		t.Fatal("terminal job was mutable")
	}
	if _, err := w.pool.Exec(ctx, `update strategy_revisions set locked_at=now() where id=$1`, m.BottomStrategyRevisionID); err != nil {
		t.Fatal(err)
	}
	if err := load(); err != nil {
		t.Fatalf("locked revision rejected: %v", err)
	}
}

const testSeriesID = "match-set:workshop:practice:series-v1:12345678-1234-1234-1234-123456789abc"

func seriesExample(m runtimeServiceMatch, slot int) (runtimeServiceMatch, string) {
	slug := []string{"cautious", "reckless", "centerline-bully", "corner-lurker", "backstab-hunter"}[slot/4]
	m.MatchID = fmt.Sprintf("match:%s:%d", testSeriesID, slot)
	m.TopPlayerID = "player:opponent:" + slug
	first := m.BottomPlayerID
	if slot%2 == 1 {
		first = m.TopPlayerID
	}
	if slot%4 >= 2 {
		m.TopPlayerID, m.BottomPlayerID = m.BottomPlayerID, m.TopPlayerID
		m.TopStrategyRevisionID, m.BottomStrategyRevisionID = m.BottomStrategyRevisionID, m.TopStrategyRevisionID
	}
	if slot%4 == 1 || slot%4 == 2 {
		m.Seed += "1"
	}
	return m, first
}

func TestLocalWorkshopRevisionSettings(t *testing.T) {
	base, _ := localPracticeExample()
	settings := []string{"", "structured-v1:", "stone-cover-v1:", "full-cover-v1:", "structured-v1:stone-cover-v1:", "structured-v1:full-cover-v1:"}
	for _, a := range settings {
		for _, b := range settings {
			m := base.Match
			m.BottomStrategyRevisionID = "revision:" + a + "blue"
			m.TopStrategyRevisionID = "revision:" + b + "orange"
			if validPracticeMatch(m) != (a == b) {
				t.Fatalf("unexpected single Match admission for %q / %q", a, b)
			}
			for _, id := range []string{testSeriesID, testRematchID} {
				m.MatchID = "match:" + id + ":0"
				if validPracticeMatch(m) != (a == "" && b == "") {
					t.Fatalf("unexpected series admission for %q / %q", a, b)
				}
			}
		}
	}
}

func TestLocalWorkshopTopSolo(t *testing.T) {
	base, _ := localPracticeExample()
	m := base.Match
	m.TopPlayerID, m.BottomPlayerID = m.BottomPlayerID, m.TopPlayerID
	m.TopStrategyRevisionID, m.BottomStrategyRevisionID = m.BottomStrategyRevisionID, m.TopStrategyRevisionID
	m.Seed = "seed:smoke:001:practice1"
	if !validPracticeMatch(m) || practiceInitialPlayer(m) != m.TopPlayerID {
		t.Fatal("top solo must give the author initiative")
	}
	input, response := practiceExampleFor(m, practicePlayer)
	raw, _ := json.Marshal(response)
	if _, err := practiceChronicle(&input, raw); err != nil {
		t.Fatal(err)
	}
	m.Seed = base.Match.Seed
	if !validPracticeMatch(m) || practiceInitialPlayer(m) != m.BottomPlayerID {
		t.Fatal("top second must give the opponent initiative")
	}
	m.BottomStrategyRevisionID = m.TopStrategyRevisionID
	if validPracticeMatch(m) {
		t.Fatal("mirror admitted for a preset")
	}
	m.BottomPlayerID = personalOpponent
	if !validPracticeMatch(m) {
		t.Fatal("personal mirror rejected")
	}
}

func TestLocalWorkshopSeries(t *testing.T) {
	base, _ := localPracticeExample()
	for slot := range 20 {
		m, first := seriesExample(base.Match, slot)
		if !validPracticeMatch(m) || practiceInitialPlayer(m) != first {
			t.Fatalf("rejected condition %d", slot)
		}
		input, response := practiceExampleFor(m, first)
		raw, _ := json.Marshal(response)
		if _, err := practiceChronicle(&input, raw); err != nil {
			t.Fatalf("replay %d: %v", slot, err)
		}
		other := m.BottomPlayerID
		if first == other {
			other = m.TopPlayerID
		}
		response.FinalState["initialInitiativePlayerId"] = other
		raw, _ = json.Marshal(response)
		if _, err := practiceChronicle(&input, raw); err == nil {
			t.Fatalf("wrong initiative %d", slot)
		}
		swapped := m
		swapped.TopPlayerID, swapped.BottomPlayerID = m.BottomPlayerID, m.TopPlayerID
		wrongSeed := m
		wrongSeed.Seed = map[string]string{"seed:smoke:001:practice": "seed:smoke:001:practice1", "seed:smoke:001:practice1": "seed:smoke:001:practice"}[m.Seed]
		otherOpponent, _ := seriesExample(base.Match, (slot+4)%20)
		otherOpponent.MatchID = m.MatchID
		if validPracticeMatch(swapped) || validPracticeMatch(wrongSeed) || validPracticeMatch(otherOpponent) {
			t.Fatalf("accepted wrong condition %d", slot)
		}
	}
	for _, id := range []string{"match:" + testSeriesID + ":00", "match:" + testSeriesID + ":20", "match:" + testSeriesID + ":-1", strings.TrimSuffix(base.Match.MatchID, "0") + "1"} {
		m := base.Match
		m.MatchID = id
		if validPracticeMatch(m) {
			t.Errorf("accepted %s", id)
		}
	}
}

const testRematchID = "match-set:workshop:practice:rematch-v1:cautious:12345678-1234-1234-1234-123456789abc"

func TestLocalWorkshopRematch(t *testing.T) {
	base, _ := localPracticeExample()
	for index, slug := range practiceOpponents {
		id := strings.Replace(testRematchID, "cautious", slug, 1)
		for slot := range 4 {
			m, first := seriesExample(base.Match, index*4+slot)
			m.MatchID = fmt.Sprintf("match:%s:%d", id, slot)
			if !validPracticeMatch(m) || practiceInitialPlayer(m) != first {
				t.Fatalf("rematch differs from series at %s", m.MatchID)
			}
			other, _ := seriesExample(base.Match, ((index+1)%5)*4+slot)
			other.MatchID = m.MatchID
			swapped := m
			swapped.BottomPlayerID, swapped.TopPlayerID = m.TopPlayerID, m.BottomPlayerID
			wrongSeed, _ := seriesExample(base.Match, index*4+(slot^1))
			wrongSeed.MatchID = m.MatchID
			if validPracticeMatch(other) || validPracticeMatch(swapped) || validPracticeMatch(wrongSeed) {
				t.Fatalf("accepted wrong rematch condition at %s", m.MatchID)
			}
		}
	}
	for _, id := range []string{
		testRematchID + ":00", testRematchID + ":4", testRematchID + ":19", testRematchID + ":-1",
		strings.Replace(testRematchID, "cautious", "unknown", 1) + ":0",
		strings.Replace(testRematchID, "cautious", "", 1) + ":0",
		strings.Replace(testRematchID, "abc", "ABC", 1) + ":0",
		strings.Replace(testRematchID, "v1:", "v2:", 1) + ":0",
	} {
		m := base.Match
		m.MatchID = "match:" + id
		if validPracticeMatch(m) {
			t.Errorf("accepted %s", m.MatchID)
		}
	}
}

func TestLocalWorkshopLoadFrozenRevision(t *testing.T) {
	w, match := setupPracticeQueue(t)
	ctx := t.Context()
	previous := map[string]any{"spec": "cowards-rules-v1.4", "engine": "engine-kernel-v1.37-candidate-1"}
	if _, err := w.pool.Exec(ctx, `update strategy_revisions set engine_compatibility=$1, locked_at=now() where id=$2`, previous, match.BottomStrategyRevisionID); err != nil {
		t.Fatal(err)
	}
	var revision runtimeServiceStrategyRevision
	if err := w.loadRevision(ctx, match.BottomStrategyRevisionID, "", &revision); err != nil {
		t.Fatal(err)
	}
	if !jsonValuesEqual(revision.EngineCompatibility, previous) {
		t.Fatal("changed frozen revision metadata")
	}
}

func TestLocalWorkshopFrozenRevision(t *testing.T) {
	current := currentSemanticAuthorityGenerated()
	for _, test := range []struct {
		rules, engine string
		allowed       bool
	}{
		{current.Rules, current.Engine, true},
		{"cowards-rules-v1.4", "engine-kernel-v1.37-candidate-1", true},
		{current.Rules, "engine-kernel-v1.37-candidate-1", false},
		{"cowards-rules-v1.4", current.Engine, false},
		{"", "", false},
	} {
		if localRevisionCompatible(map[string]any{"spec": test.rules, "engine": test.engine}) != test.allowed {
			t.Fatalf("unexpected admission for %s and %s", test.rules, test.engine)
		}
	}
}

func TestLocalWorkshopReview(t *testing.T) {
	base, _ := localPracticeExample()
	m, first := seriesExample(base.Match, 2)
	_, response := practiceExampleFor(m, first)
	recording := response.Chronicle
	if *reviewPractice(recording) != (practiceReview{}) {
		t.Fatal("empty review")
	}
	events := sliceValue(recording, "events")[:1]
	add := func(kind string, payload map[string]any) {
		events = append(events, map[string]any{"type": kind, "sequence": len(events), "payload": payload})
	}
	add("SOLDIER_STONED", map[string]any{"soldierId": "bottom-soldier-1", "reason": "BACKSTAB"})
	add("SOLDIER_FELL", map[string]any{"soldierId": "bottom-soldier-2"})
	add("RUNTIME_VIOLATION", map[string]any{"playerId": m.BottomPlayerID})
	add("SOLDIER_STONED", map[string]any{"soldierId": "top-soldier-1", "reason": "TURN_TO_STONE"})
	add("SOLDIER_STONED", map[string]any{"soldierId": "top-soldier-2", "reason": "BACKSTAB"})
	add("SOLDIER_STONED", map[string]any{"soldierId": "top-soldier-3", "reason": "NO_ADVANCE"})
	add("RUNTIME_VIOLATION", map[string]any{"playerId": m.TopPlayerID})
	add("RUNTIME_VIOLATION", map[string]any{"ownerPlayerId": m.TopPlayerID, "soldierId": "top-soldier-4"})
	add("SOLDIER_FELL", map[string]any{"soldierId": "top-soldier-2"})
	recording["events"] = events
	want := practiceReview{Backstabs: 1, NoAdvance: 1, ChosenStone: 1, Falls: 1, Violations: 2, FirstSequence: 4}
	if got := reviewPractice(recording); *got != want {
		t.Fatalf("wrong local events: %+v", got)
	}
	// The same loss in v4 leaves no statue and is separate from edge falls.
	events[6] = map[string]any{"type": "SOLDIER_FELL", "sequence": 6, "payload": map[string]any{"soldierId": "top-soldier-3", "reason": "NO_ADVANCE"}}
	if got := reviewPractice(recording); *got != want {
		t.Fatalf("wrong v4 loss attribution: %+v", got)
	}
}

func setupReadyQueue(t *testing.T) (*localWorkshop, runtimeServiceMatch, func(string, int, runtimeServiceMatch)) {
	t.Helper()
	ctx := t.Context()
	w, base := setupPracticeQueue(t)
	w.internalToken = "internal"
	if _, err := w.pool.Exec(ctx, `insert into strategies(id,owner_user_id,name) values ('strategy:cautious','user:local','Cautious');
	update strategy_revisions set locked_at=now() where strategy_id='strategy:local-workshop'`); err != nil {
		t.Fatal(err)
	}
	hash := hashStrategySourceForGo("b")
	if _, err := w.pool.Exec(ctx, `update strategy_revisions set strategy_id='strategy:cautious',source_hash=$1,
	runtime=r.runtime,engine_compatibility=r.engine_compatibility,validation=$2,locked_at=now()
	from (select runtime,engine_compatibility from strategy_revisions where strategy_id='strategy:local-workshop') r
	where id='revision:top'`, hash, map[string]any{"valid": true, "sourceHash": hash, "sourceBytes": 1}); err != nil {
		t.Fatal(err)
	}
	insert := func(setID string, slot int, m runtimeServiceMatch) {
		t.Helper()
		if _, err := w.pool.Exec(ctx, `insert into local_workshop_matches
		(id,match_set_id,seed,arena_variant,bottom_player_id,top_player_id,bottom_strategy_revision_id,top_strategy_revision_id,slot)
		values($1,$2,$3,$4,$5,$6,$7,$8,$9)`, fmt.Sprintf("match:%s:%d", setID, slot), setID, m.Seed, m.ArenaVariant, m.BottomPlayerID, m.TopPlayerID, m.BottomStrategyRevisionID, m.TopStrategyRevisionID, slot); err != nil {
			t.Fatal(err)
		}
	}
	return w, base, insert
}

func TestLocalWorkshopRecentSolo(t *testing.T) {
	w, base, insert := setupReadyQueue(t)
	set := strings.TrimSuffix(strings.TrimPrefix(base.MatchID, "match:"), ":0")
	insert(set, 0, base)
	m, _ := seriesExample(base, 0)
	insert(testRematchID, 0, m)
	rows, err := w.recentSolo(t.Context(), "user:local")
	if err != nil || len(rows) != 1 || rows[0].Match.MatchID != base.MatchID || rows[0].RevisionID != base.BottomStrategyRevisionID || rows[0].Match.HasReplay {
		t.Fatalf("wrong practice history: %+v %v", rows, err)
	}
	summary, err := w.practiceSummary(t.Context(), set, "user:local")
	if err != nil || rows[0].OpponentRevisionID != base.TopStrategyRevisionID || summary.OpponentRevisionID != base.TopStrategyRevisionID {
		t.Fatalf("solo opponent missing from history or status: %+v %+v %v", rows, summary, err)
	}
	if _, err := w.practiceSummary(t.Context(), set, "user:other"); err != pgx.ErrNoRows {
		t.Fatalf("shared status: %v", err)
	}
	if other, err := w.recentSolo(t.Context(), "user:other"); err != nil || len(other) != 0 {
		t.Fatalf("shared history: %+v %v", other, err)
	}
}

func TestLocalWorkshopSlots(t *testing.T) {
	ctx := t.Context()
	w, base, insert := setupReadyQueue(t)
	w.slots = make(chan struct{}, 2)
	for i := range 4 {
		m, _ := seriesExample(base, i)
		insert(testRematchID, i, m)
	}
	// Simulate one pre-dispatch refusal from a runner still draining at restart.
	var calls atomic.Int32
	entered := make(chan string, 4)
	release := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		var req practiceRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			t.Error(err)
			return
		}
		n := calls.Add(1)
		if n == 1 {
			http.Error(rw, `{"ok":false,"error":"practice_busy"}`, 503)
			return
		}
		if n == 4 {
			http.Error(rw, `{"ok":false,"error":"practice_provider_unavailable"}`, 503)
			return
		}
		entered <- req.Match.MatchID
		<-release
		_, response := practiceExampleFor(req.Match, practiceInitialPlayer(req.Match))
		json.NewEncoder(rw).Encode(response)
	}))
	defer srv.Close()
	unblock := sync.OnceFunc(func() { close(release) })
	defer unblock()
	w.client, w.endpoint = srv.Client(), srv.URL
	done := make(chan goMatchOrchestrationResult, 2)
	run := func(ids []string) {
		result, err := w.runOnce(ctx, ids)
		if err != nil {
			t.Error(err)
		}
		done <- result
	}
	ids := []string{"match:" + testRematchID + ":0", "match:" + testRematchID + ":1"}
	go run(ids)
	go run(nil)
	claimed := map[string]bool{}
	for range 2 {
		select {
		case id := <-entered:
			if claimed[id] {
				t.Fatal("duplicate claim")
			}
			claimed[id] = true
		case <-time.After(5 * time.Second):
			t.Fatal("two slots did not run")
		}
	}
	if result, err := w.runOnce(ctx, nil); err != nil || result.Status != "idle" {
		t.Fatal("third claim while busy")
	}
	unblock()
	for range 2 {
		result := <-done
		if !claimed[result.MatchID] || result.Status != "complete" {
			t.Fatal("wrong completion", result)
		}
		delete(claimed, result.MatchID)
	}
	if result, err := w.runOnce(ctx, nil); err != nil || result.Status != "failed_system" || calls.Load() != 4 {
		t.Fatal("unexpected retry or player result", result, err)
	}
	var complete, failed, pending int
	if err := w.pool.QueryRow(ctx, `select count(*) filter(where status='complete' and chronicle is not null),
 count(*) filter(where status='failed_system' and outcome is null and chronicle is null),
 count(*) filter(where status='pending' and claimed_at is null) from local_workshop_matches`).Scan(&complete, &failed, &pending); err != nil || complete != 2 || failed != 1 || pending != 1 {
		t.Fatal("wrong terminal or pending rows", complete, failed, pending, err)
	}
}

func TestLocalWorkshopSeriesReads(t *testing.T) {
	ctx := t.Context()
	w, base, insert := setupReadyQueue(t)
	srv := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		var req practiceRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Strategies.Bottom.ID != base.TopStrategyRevisionID || req.Strategies.Top.ID != base.BottomStrategyRevisionID {
			t.Error("wrong side assignment")
		}
		_, response := practiceExampleFor(req.Match, practicePlayer)
		json.NewEncoder(rw).Encode(response)
	}))
	defer srv.Close()
	w.client, w.endpoint = srv.Client(), srv.URL
	get := func(path string, out any) {
		r := httptest.NewRequest("GET", "/internal/workshop/"+path, nil)
		r.Header.Set("X-Cowards-Internal-Token", w.internalToken)
		rw := httptest.NewRecorder()
		w.routes().ServeHTTP(rw, r)
		if rw.Code != 200 || json.Unmarshal(rw.Body.Bytes(), out) != nil || strings.Contains(rw.Body.String(), "source") || strings.Contains(rw.Body.String(), "payload") {
			t.Fatalf("invalid summary %s", rw.Body.String())
		}
	}
	for _, trial := range []struct {
		id   string
		size int
	}{{testSeriesID, 20}, {testRematchID, 4}} {
		for i := trial.size - 1; i >= 0; i-- {
			m, _ := seriesExample(base, i)
			insert(trial.id, i, m)
			if i == 1 {
				if _, err := w.practiceSummary(ctx, trial.id, "user:local"); err == nil {
					t.Fatalf("accepted incomplete %s", trial.id)
				}
			}
		}
		if result, err := w.runOnce(ctx, []string{"match:" + trial.id + ":2"}); err != nil || result.Status != "complete" {
			t.Fatalf("result %+v %v", result, err)
		}
		var summary practiceTestSummary
		get("tests/"+trial.id, &summary)
		if len(summary.Matches) != trial.size || len(summary.OpponentRevisionIDs) != trial.size || summary.RevisionID != base.BottomStrategyRevisionID {
			t.Fatalf("invalid summary %+v", summary)
		}
		for i, row := range summary.Matches {
			if row.MatchID != fmt.Sprintf("match:%s:%d", trial.id, i) || summary.OpponentRevisionIDs[i] != base.TopStrategyRevisionID {
				t.Fatalf("order %d %+v", i, row)
			}
			if i == 2 {
				var result runtimeSemanticOutcomeV117
				if !row.HasReplay || row.Review == nil || json.Unmarshal(row.Outcome, &result) != nil || result.Type != "DRAW" {
					t.Fatalf("missing outcome %+v", row)
				}
			} else if row.HasReplay || row.Outcome != nil || row.Review != nil {
				t.Fatalf("premature outcome %+v", row)
			}
		}
	}

	var history struct {
		Series []practiceSeriesRef `json:"series"`
	}
	get("series", &history)
	if len(history.Series) != 2 || history.Series[0] != (practiceSeriesRef{testRematchID, base.BottomStrategyRevisionID, "arena:smoke:v1"}) || history.Series[1] != (practiceSeriesRef{testSeriesID, base.BottomStrategyRevisionID, "arena:smoke:v1"}) {
		t.Fatalf("mixed history %+v", history)
	}
	// A completed run from the original series schema has no chosenStone
	// count. Only the local Soldier's event should enter the public summary.
	if _, err := w.pool.Exec(ctx, `update local_workshop_matches set status='running', claimed_at=now()
		where match_set_id=$1 and slot=0`, testSeriesID); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(ctx, `update local_workshop_matches set status='complete', finished_at=now(),
		review='{"firstSequence":0}', chronicle='{
		  "snapshots":[{"board":{"soldiers":[{"id":"local","ownerPlayerId":"player:workshop-local"}]}}],
		  "events":[{},{"type":"SOLDIER_STONED","payload":{"soldierId":"other","reason":"TURN_TO_STONE"}},
		    {"type":"SOLDIER_STONED","payload":{"soldierId":"local","reason":"TURN_TO_STONE"}}]
		}' where match_set_id=$1 and slot=0`, testSeriesID); err != nil {
		t.Fatal(err)
	}
	var old practiceTestSummary
	get("tests/"+testSeriesID, &old)
	if r := old.Matches[0].Review; r == nil || r.ChosenStone != 1 || r.FirstSequence != 2 {
		t.Fatalf("incorrect legacy STONE review: %+v", r)
	}
	// Reject a rematch with another opponent substituted at one position.
	wrongID := strings.Replace(testRematchID, "12345678", "12345679", 1)
	for i := range 4 {
		slot := i
		if i == 2 {
			slot += 4
		}
		m, _ := seriesExample(base, slot)
		insert(wrongID, i, m)
	}
	if _, err := w.practiceSummary(ctx, wrongID, "user:local"); err == nil {
		t.Fatal("accepted mixed rematch opponents")
	}

	// New rematches share the same 12-run history window as the full series.
	for i := range 12 {
		id := strings.Replace(testRematchID, "12345678", fmt.Sprintf("%08d", i), 1)
		for slot := range 4 {
			m, _ := seriesExample(base, slot)
			insert(id, slot, m)
		}
	}
	get("series", &history)
	if len(history.Series) != 12 || history.Series[0].MatchSetID != strings.Replace(testRematchID, "12345678", "00000011", 1) || history.Series[11].MatchSetID != strings.Replace(testRematchID, "12345678", "00000000", 1) {
		t.Fatalf("expected latest twelve rematches, got %+v", history)
	}
}

func TestLocalWorkshopDispatchUsesFreshConnectionsAndDoesNotReplayDisconnect(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !r.Close {
			t.Error("Match dispatch allowed connection reuse")
		}
		switch calls.Add(1) {
		case 1:
			w.WriteHeader(http.StatusServiceUnavailable)
			fmt.Fprint(w, `{"ok":false,"error":"practice_busy"}`)
		default:
			conn, _, err := w.(http.Hijacker).Hijack()
			if err != nil {
				t.Error(err)
				return
			}
			conn.Close()
		}
	}))
	defer srv.Close()
	w := localWorkshop{client: srv.Client(), endpoint: srv.URL}
	_, err := w.callRuntime(context.Background(), &practiceRequest{})
	if err == nil || calls.Load() != 2 || !strings.Contains(err.Error(), "runtime") {
		t.Fatalf("calls=%d error=%v", calls.Load(), err)
	}
}
