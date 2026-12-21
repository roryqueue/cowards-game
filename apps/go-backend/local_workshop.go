//go:build localworkshop

package main

// Local practice and unranked competitions share this queue. No production
// routes, receipts or installed authority are available here.
import (
	"bytes"
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const localContract = "local-workshop-v4"

type localWorkshop struct {
	slots                          chan struct{}
	pool                           *pgxpool.Pool
	client                         *http.Client
	endpoint, token, internalToken string
}

func localLoopback(host string) bool {
	return host == "127.0.0.1" || host == "::1" || host == "localhost"
}

func newLocalWorkshop(ctx context.Context) (*localWorkshop, error) {
	capacity := 1
	switch os.Getenv("COWARDS_LOCAL_MATCH_SLOTS") {
	case "", "1":
	case "2":
		capacity = 2
	default:
		return nil, errors.New("local workshop requires COWARDS_LOCAL_MATCH_SLOTS of 1 or 2")
	}
	host, _, err := net.SplitHostPort(listenAddr())
	runtime, parseErr := url.Parse(os.Getenv("COWARDS_RUNTIME_SERVICE_URL"))
	token := runtimeServicePrivateArtifactToken()
	internalToken := strings.TrimSpace(os.Getenv("COWARDS_GO_BACKEND_INTERNAL_TOKEN"))
	if os.Getenv("COWARDS_LOCAL_WORKSHOP") != "1" || dataMode() != "local-workshop" || os.Getenv("NODE_ENV") == "production" ||
		err != nil || !localLoopback(host) || parseErr != nil || runtime.Scheme != "http" || runtime.User != nil || !localLoopback(runtime.Hostname()) ||
		runtime.Port() == "" || (runtime.Path != "" && runtime.Path != "/") || runtime.RawQuery != "" || runtime.Fragment != "" ||
		len(internalToken) < 32 || len(token) < 32 || internalToken == token {
		return nil, errors.New("local workshop requires explicit local mode, loopback addresses and separate credentials")
	}
	db := os.Getenv("DATABASE_URL")
	uri, err := url.Parse(db)
	if err != nil || (uri.Scheme != "postgres" && uri.Scheme != "postgresql") || !localLoopback(uri.Hostname()) || uri.RawQuery != "" || uri.Fragment != "" ||
		(uri.Path != "/cowards_workshop" && uri.Path != "/cowards_workshop_test") {
		return nil, errors.New("local workshop requires a dedicated loopback database")
	}
	pool, err := pgxpool.New(ctx, db)
	if err != nil {
		return nil, errors.New("invalid workshop database configuration")
	}
	if _, err := pool.Exec(ctx, "select id,slot,outcome,review from local_workshop_matches limit 0"); err != nil {
		pool.Close()
		return nil, errors.New("initialize the local workshop database before starting Go")
	}
	return &localWorkshop{
		slots: make(chan struct{}, capacity), pool: pool, endpoint: runtime.JoinPath("local/execute-match").String(), token: token, internalToken: internalToken,
		client: &http.Client{Transport: &http.Transport{DisableCompression: true},
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
	}, nil
}

func serveLocalWorkshop() {
	ctx := context.Background()
	w, err := newLocalWorkshop(ctx)
	if err != nil {
		log.Fatal(err)
	}
	defer w.pool.Close()
	listener, err := net.Listen("tcp", listenAddr())
	if err != nil {
		log.Fatal(err)
	}
	if os.Getenv("COWARDS_GO_ORCHESTRATION") != "0" {
		for range cap(w.slots) {
			go w.poll(ctx)
		}
	}
	log.Printf("local Workshop listening on %s (Match slots: %d)", listener.Addr(), cap(w.slots))
	server := http.Server{Handler: w.routes(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, IdleTimeout: 30 * time.Second}
	if err := server.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

func (w *localWorkshop) routes() http.Handler {
	mux := http.NewServeMux()
	w.registerCompetitions(mux)
	auth := &LiveServer{pool: w.pool, now: time.Now}
	mux.HandleFunc("GET /auth/session", auth.authSession)
	mux.HandleFunc("POST /auth/session", auth.signIn)
	mux.HandleFunc("POST /auth/sign-up", auth.signUp)
	mux.HandleFunc("DELETE /auth/session", auth.signOut)
	mux.HandleFunc("GET /account/strategy-revisions", auth.listStrategyRevisions)
	mux.HandleFunc("GET /account/strategy-revisions/{strategyRevisionId}/source", auth.strategyRevisionSource)
	mux.HandleFunc("GET /health", func(rw http.ResponseWriter, r *http.Request) {
		writeJSON(rw, 200, json.RawMessage(`{"status":"ok","mode":"local-workshop","counted":false}`))
	})
	mux.HandleFunc("GET /internal/workshop/matches/{matchId}/chronicle", func(rw http.ResponseWriter, r *http.Request) {
		var artifact json.RawMessage
		err := w.pool.QueryRow(r.Context(), "select chronicle from local_workshop_matches where id=$1 and status='complete'", r.PathValue("matchId")).Scan(&artifact)
		localReply(rw, err, map[string]any{"chronicle": artifact})
	})
	mux.HandleFunc("GET /internal/workshop/tests", func(rw http.ResponseWriter, r *http.Request) {
		matches, err := w.recentSolo(r.Context(), practiceOwner(r))
		localReply(rw, err, map[string]any{"runs": matches})
	})
	mux.HandleFunc("GET /internal/workshop/tests/{matchSetId}", func(rw http.ResponseWriter, r *http.Request) {
		summary, err := w.practiceSummary(r.Context(), r.PathValue("matchSetId"), practiceOwner(r))
		localReply(rw, err, summary)
	})
	mux.HandleFunc("GET /internal/workshop/series", func(rw http.ResponseWriter, r *http.Request) {
		series, err := w.recentPracticeSeries(r.Context(), practiceOwner(r))
		localReply(rw, err, map[string]any{"series": series})
	})
	mux.HandleFunc("POST /internal/match-jobs/run-once", func(rw http.ResponseWriter, r *http.Request) {
		ids, ok := decodeRunMatchJobOnceAllowlist(rw, r)
		if !ok {
			return
		}
		if len(ids) == 0 {
			http.Error(rw, "Specify a local Match", 400)
			return
		}
		result, err := w.runOnce(r.Context(), ids)
		localReply(rw, err, result)
	})
	return http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		rw.Header().Set("Cache-Control", "no-store")
		if r.URL.Path != "/health" && subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Cowards-Internal-Token")), []byte(w.internalToken)) != 1 {
			http.Error(rw, "Forbidden", http.StatusForbidden)
			return
		}
		mux.ServeHTTP(rw, r)
	})
}

// The web server resolves the session before calling these internal routes.
// A missing header selects the existing single-user Workshop only.
func practiceOwner(r *http.Request) string {
	if owner := r.Header.Get("X-Cowards-Workshop-Owner"); owner != "" {
		return owner
	}
	return "user:local"
}

func localReply(rw http.ResponseWriter, err error, value any) {
	if errors.Is(err, pgx.ErrNoRows) {
		http.Error(rw, "Not found", 404)
		return
	}
	payload, marshalErr := json.Marshal(value)
	if err != nil || marshalErr != nil {
		http.Error(rw, "Workshop unavailable", 503)
		return
	}
	writeJSON(rw, 200, payload)
}

func (w *localWorkshop) poll(ctx context.Context) {
	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if _, err := w.runOnce(ctx, nil); err != nil {
				log.Print("Unable to process local Workshop queue")
			}
		}
	}
}

type practiceRequest struct {
	ContractVersion string              `json:"contractVersion"`
	RequestID       string              `json:"requestId"`
	Match           runtimeServiceMatch `json:"match"`
	Strategies      struct {
		Bottom runtimeServiceStrategyRevision `json:"bottom"`
		Top    runtimeServiceStrategyRevision `json:"top"`
	} `json:"strategies"`
}

func (w *localWorkshop) runOnce(ctx context.Context, ids []string) (goMatchOrchestrationResult, error) {
	var result goMatchOrchestrationResult
	// Both manual and background callers reserve capacity before claiming.
	select {
	case w.slots <- struct{}{}:
		defer func() { <-w.slots }()
	default:
		result.Status = "idle"
		return result, nil
	}
	// A crashed executor cannot issue a result later. Fail closed once the
	// request deadline plus one minute of bookkeeping time has expired.
	if _, err := w.pool.Exec(ctx, `update local_workshop_matches set status='failed_system',finished_at=now()
  where rules_version='cowards-rules-v4.0.0' and status='running' and claimed_at < now()-interval '5 minutes' and ($1::text[] is null or id=any($1))`, ids); err != nil {
		return result, err
	}
	input := practiceRequest{ContractVersion: localContract}
	m := &input.Match
	err := w.pool.QueryRow(ctx, `
  update local_workshop_matches set status='running',claimed_at=now()
  where id=(select id from local_workshop_matches
    where rules_version='cowards-rules-v4.0.0' and status='pending' and ($1::text[] is null or id=any($1))
    order by created_at,slot,id limit 1 for update skip locked)
  returning id,seed,arena_variant,bottom_player_id,top_player_id,bottom_strategy_revision_id,top_strategy_revision_id`, ids).
		Scan(&m.MatchID, &m.Seed, &m.ArenaVariant, &m.BottomPlayerID, &m.TopPlayerID, &m.BottomStrategyRevisionID, &m.TopStrategyRevisionID)
	if errors.Is(err, pgx.ErrNoRows) {
		result.Status = "idle"
		return result, nil
	}
	if err != nil {
		return result, err
	}
	input.RequestID = "practice:" + m.MatchID
	result.MatchID = m.MatchID
	var chronicle any
	var review *practiceReview
	// Once claimed, a disconnected manual client cannot cancel a Match or
	// release its slot early. Busy retries share the original execution budget.
	runCtx, stop := context.WithTimeout(context.WithoutCancel(ctx), 4*time.Minute)
	defer stop()
	recording, err := w.execute(runCtx, &input)
	result.Status = "complete"
	if err != nil {
		log.Printf("Local practice failed: %s", err)
		result.Status = "failed_system"
	} else {
		chronicle = recording
		if practiceBatchMatchID.MatchString(m.MatchID) {
			review = reviewPractice(recording)
		}
	}
	// Even a disconnected manual caller must not leave a claimed job running.
	commitCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
	defer cancel()
	start := time.Now()
	tag, err := w.pool.Exec(commitCtx, `update local_workshop_matches set status=$2,chronicle=$3,review=$4,finished_at=now()
  where id=$1 and status='running'`, m.MatchID, result.Status, chronicle, review)
	logPracticeTime("persist", start)
	if err != nil || tag.RowsAffected() != 1 {
		return result, errors.New("local practice completion unavailable")
	}
	return result, nil
}

const (
	practicePlayer     = "player:workshop-local"
	duelPlayerA        = "player:duel:a"
	duelPlayerB        = "player:duel:b"
	practiceUUID       = `[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}`
	practiceConditions = 4
)

var practiceOpponents = [...]string{"cautious", "reckless", "centerline-bully", "corner-lurker", "backstab-hunter"}
var practiceSingleMatchID = regexp.MustCompile(`^match:match-set:workshop:practice:` + practiceUUID + `:0$`)
var duelMatchID = regexp.MustCompile(`^match:(match-set:workshop:practice:duel-v1:` + practiceUUID + `):([0-3])$`)

// Both the Go worker and the history query use the same versioned roster.
// Capture 1 is an opponent slug only for a four-condition rematch.
var practiceBatchPattern = `match-set:workshop:practice:(?:series-v1:|rematch-v1:(` + strings.Join(practiceOpponents[:], "|") + `):)` + practiceUUID
var practiceBatchID = regexp.MustCompile(`^` + practiceBatchPattern + `$`)
var practiceBatchMatchID = regexp.MustCompile(`^match:` + practiceBatchPattern + `:(0|[1-9][0-9]?)$`)

func practiceBatchSize(slug string) int {
	if slug != "" {
		return practiceConditions
	}
	return len(practiceOpponents) * practiceConditions
}

// Entrant A is local in practice and the first entrant of a duel otherwise.
// The explicit condition determines initiative,
// and the seed must give legacy public readers the same answer.
func practiceInitialPlayer(m runtimeServiceMatch) string {
	slot := 0
	entrant := practicePlayer
	opponent := m.TopPlayerID
	if duel := duelMatchID.FindStringSubmatch(m.MatchID); duel != nil {
		entrant, opponent = duelPlayerA, duelPlayerB
		slot, _ = strconv.Atoi(duel[2])
	} else if practiceSingleMatchID.MatchString(m.MatchID) {
		// Recover the solo condition from the frozen roles and replay seed.
		if m.TopPlayerID == practicePlayer {
			slot, opponent = 2, m.BottomPlayerID
		}
		if (slot == 0 && m.Seed == "seed:smoke:001:practice1") || (slot == 2 && m.Seed == "seed:smoke:001:practice") {
			slot++
		}
		if opponent != "player:opponent:cautious" && opponent != "player:opponent:reckless" && opponent != personalOpponent {
			return ""
		}
	} else {
		parts := practiceBatchMatchID.FindStringSubmatch(m.MatchID)
		if parts == nil {
			return ""
		}
		slug := parts[1]
		slot, _ = strconv.Atoi(parts[2])
		if slot >= practiceBatchSize(slug) {
			return ""
		}
		if slug == "" {
			slug = practiceOpponents[slot/practiceConditions]
		}
		opponent = "player:opponent:" + slug
	}
	catalog, ok := arenaSetAuthorityV137CandidateBySemanticAuthorityKey(currentSemanticAuthorityGenerated().SemanticAuthorityKey)
	if !ok || len(catalog.ConditionRows) != practiceConditions {
		return ""
	}
	condition := catalog.ConditionRows[slot%practiceConditions]
	players := map[string]string{"a": entrant, "b": opponent}
	seed := "seed:smoke:001:practice"
	if condition.InitialInitiative == condition.Top {
		seed = "seed:smoke:001:practice1"
	}
	if m.Seed != seed || m.BottomPlayerID != players[condition.Bottom] || m.TopPlayerID != players[condition.Top] {
		return ""
	}
	return players[condition.InitialInitiative]
}

func localOrders(id string) string {
	if strings.Contains(id, ":structured-v1:") {
		return "structured-v1"
	}
	return "json-v1"
}

func localVisibility(id string) string {
	for _, mode := range []string{"stone-cover-v1", "full-cover-v1"} {
		if strings.Contains(id, ":"+mode+":") {
			return mode
		}
	}
	return "clear-v1"
}

const personalOpponent = "player:opponent:personal"

func personalPractice(m runtimeServiceMatch) bool {
	return practiceSingleMatchID.MatchString(m.MatchID) && (m.BottomPlayerID == personalOpponent || m.TopPlayerID == personalOpponent)
}

func validPracticeMatch(m runtimeServiceMatch) bool {
	// The versioned series and its rematches share the frozen JSON / Clear roster.
	if practiceBatchMatchID.MatchString(m.MatchID) && (localOrders(m.BottomStrategyRevisionID) != "json-v1" || localVisibility(m.BottomStrategyRevisionID) != "clear-v1") {
		return false
	}
	if practiceInitialPlayer(m) == "" || localVisibility(m.BottomStrategyRevisionID) != localVisibility(m.TopStrategyRevisionID) || localOrders(m.BottomStrategyRevisionID) != localOrders(m.TopStrategyRevisionID) ||
		m.BottomStrategyRevisionID == "" || m.TopStrategyRevisionID == "" || (m.BottomStrategyRevisionID == m.TopStrategyRevisionID && !personalPractice(m)) ||
		!validateGoCanonicalArena(m.ArenaVariant).OK {
		return false
	}
	catalog, ok := arenaSetAuthorityV137CandidateBySemanticAuthorityKey(currentSemanticAuthorityGenerated().SemanticAuthorityKey)
	if !ok {
		return false
	}
	for _, arena := range catalog.Arenas {
		if arena.ID == stringValue(m.ArenaVariant, "id") && arena.Status == "active" && arena.Schedulable {
			canonical := candidateArenaConfigV119(arena)
			for _, key := range []string{"id", "name", "initialBounds", "terrainStones"} {
				if !jsonValuesEqual(m.ArenaVariant[key], canonical[key]) {
					return false
				}
			}
			return true
		}
	}
	return false
}

func localLanguage(id string) bool {
	switch id {
	case "typescript", "python", "rust", "zig":
		return true
	}
	return false
}

// This pair describes the frozen source, not the rules for the new Match.
// The runtime still revalidates the revision and compares compiled artifacts.
func localRevisionCompatible(identity map[string]any) bool {
	current := currentSemanticAuthorityGenerated()
	rules, engine := stringValue(identity, "spec"), stringValue(identity, "engine")
	return len(identity) == 2 && ((rules == current.Rules && engine == current.Engine) ||
		(rules == "cowards-rules-v1.4" && engine == "engine-kernel-v1.37-candidate-1"))
}

func (w *localWorkshop) loadRevision(ctx context.Context, id, strategy string, s *runtimeServiceStrategyRevision) error {
	err := w.pool.QueryRow(ctx, `select id,source,source_hash,source_bytes,runtime,engine_compatibility,validation,metadata
   from strategy_revisions where id=$1 and locked_at is not null and
     (($2 <> '' and strategy_id=$2 and $2 <> 'strategy:local-workshop') or
      (($2='' or strategy_id=$2) and
       (strategy_id='strategy:local-workshop' or strategy_id like 'strategy:workshop:user:%') and
       id ~ '^strategy-revision:workshop:(typescript|python|rust|zig):(author-v1:)?(relative-v1:)?(structured-v1:)?((stone|full)-cover-v1:)?[0-9a-f]{64}$' and
       split_part(id,':',3)=runtime#>>'{language,id}' and
       metadata->'tags' @> '["local-practice"]'::jsonb))`, id, strategy).
		Scan(&s.ID, &s.Source, &s.SourceHash, &s.SourceBytes, &s.Runtime, &s.EngineCompatibility, &s.Validation, &s.Metadata)
	current := currentSemanticAuthorityGenerated()
	if err != nil || s.SourceBytes <= 0 || s.SourceBytes > 65536 || len(s.Source) != s.SourceBytes || hashStrategySourceForGo(s.Source) != s.SourceHash ||
		stringValue(s.Runtime, "abiVersion") != current.RuntimeABI || !localLanguage(stringValue(mapValue(s.Runtime, "language"), "id")) ||
		!localRevisionCompatible(s.EngineCompatibility) ||
		!boolValue(s.Validation, "valid") || stringValue(s.Validation, "sourceHash") != s.SourceHash || runtimeServiceIntValue(s.Validation, "sourceBytes") != s.SourceBytes {
		return errors.New("invalid or unlocked practice revision")
	}
	return nil
}

func (w *localWorkshop) execute(ctx context.Context, input *practiceRequest) (map[string]any, error) {
	m := input.Match
	if !validPracticeMatch(m) {
		return nil, errors.New("invalid practice Match")
	}
	if personalPractice(m) {
		var sameOwner bool
		err := w.pool.QueryRow(ctx, `select a.strategy_id=b.strategy_id from strategy_revisions a, strategy_revisions b where a.id=$1 and b.id=$2`, m.BottomStrategyRevisionID, m.TopStrategyRevisionID).Scan(&sameOwner)
		if err != nil || !sameOwner {
			return nil, errors.New("invalid personal opponent")
		}
	}
	strategy := func(player string) string {
		if player == practicePlayer || player == personalOpponent || player == duelPlayerA || player == duelPlayerB {
			return ""
		}
		return "strategy:" + strings.TrimPrefix(player, "player:opponent:")
	}
	if err := w.loadRevision(ctx, m.BottomStrategyRevisionID, strategy(m.BottomPlayerID), &input.Strategies.Bottom); err != nil {
		return nil, err
	}
	if err := w.loadRevision(ctx, m.TopStrategyRevisionID, strategy(m.TopPlayerID), &input.Strategies.Top); err != nil {
		return nil, err
	}
	return w.callRuntime(ctx, input)
}

func (w *localWorkshop) callRuntime(ctx context.Context, input *practiceRequest) (map[string]any, error) {
	body, err := json.Marshal(input)
	if err != nil {
		return nil, errors.New("invalid practice input")
	}
	for {
		recording, err := w.postPractice(ctx, input, body)
		if !errors.Is(err, errPracticeBusy) {
			return recording, err
		}
		// Only an explicit refusal before dispatch can safely be retried.
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(250 * time.Millisecond):
		}
	}
}

var errPracticeBusy = errors.New("practice runtime busy")

func (w *localWorkshop) postPractice(ctx context.Context, input *practiceRequest, body []byte) (map[string]any, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, w.endpoint, bytes.NewReader(body))
	if err != nil {
		return nil, errors.New("invalid practice service")
	}
	// A burst can arrive just as Node expires an idle keep-alive socket.
	// A Match POST cannot be safely replayed after an ambiguous disconnect.
	// Use a fresh loopback connection per dispatch, including busy retries.
	req.Close = true
	req.Header.Set(runtimeServicePrivateArtifactTokenHeader, w.token)
	req.Header.Set("Content-Type", "application/json")
	response, err := w.client.Do(req)
	if err != nil {
		// Classify without logging credentials, request bodies or URLs.
		switch {
		case errors.Is(err, context.DeadlineExceeded):
			return nil, errors.New("runtime dispatch deadline exceeded")
		case errors.Is(err, io.EOF), errors.Is(err, io.ErrUnexpectedEOF):
			return nil, errors.New("runtime disconnected before response")
		}
		var op *net.OpError
		if errors.As(err, &op) {
			return nil, fmt.Errorf("runtime transport failure during %s", op.Op)
		}
		return nil, errors.New("runtime unavailable")
	}
	defer response.Body.Close()
	if response.StatusCode == http.StatusServiceUnavailable {
		var refusal struct {
			OK    *bool  `json:"ok"`
			Error string `json:"error"`
		}
		raw, readErr := io.ReadAll(io.LimitReader(response.Body, 1024))
		if readErr == nil && len(raw) < 1024 && decodeStrictJSONUseNumber(raw, &refusal) == nil && refusal.OK != nil && !*refusal.OK && refusal.Error == "practice_busy" {
			return nil, errPracticeBusy
		}
	}
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("runtime HTTP %d", response.StatusCode)
	}
	const limit = 32 << 20
	raw, err := io.ReadAll(io.LimitReader(response.Body, limit+1))
	if err != nil || len(raw) > limit {
		return nil, errors.New("invalid runtime response size")
	}
	defer logPracticeTime("go-verify", time.Now())
	return practiceChronicle(input, raw)
}

func logPracticeTime(stage string, start time.Time) {
	if os.Getenv("COWARDS_LOCAL_TIMING") == "1" {
		log.Printf("practice-ms %s %.1f", stage, time.Since(start).Seconds()*1000)
	}
}
