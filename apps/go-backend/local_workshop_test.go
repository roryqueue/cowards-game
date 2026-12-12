//go:build localworkshop

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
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
		"initiativePlayerId": m.TopPlayerID, "initialInitiativePlayerId": m.BottomPlayerID,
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
	artifact, err := practiceChronicle(&input, raw)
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

// The browser suite exercises successful execution. Here an interrupted
// claim and an unlocked revision must both fail without a replay or retry.
func TestLocalWorkshopQueue(t *testing.T) {
	databaseURL := os.Getenv("COWARDS_GO_BACKEND_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set COWARDS_GO_BACKEND_TEST_DATABASE_URL for the isolated queue test")
	}
	ctx := context.Background()
	w := localWorkshop{pool: semanticCurrentIsolatedPool(t, ctx, databaseURL)}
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
	load := func() error {
		return w.loadRevision(ctx, m.BottomStrategyRevisionID, "strategy:local-workshop", &input.Strategies.Bottom)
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
