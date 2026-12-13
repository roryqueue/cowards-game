package main

import (
	"context"
	"crypto/subtle"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type trialEvidenceRequest struct {
	SeasonID          string   `json:"seasonId"`
	RevisionIDs       []string `json:"revisionIds"`
	EvaluationInstant string   `json:"evaluationInstant"`
}

// Only the hosted service holds the bundle verifier and deployment registry.
// Never take a lane, authority or certificate from a scheduling request.
func (server *LiveServer) trialEvidence(writer http.ResponseWriter, request *http.Request) {
	writer.Header().Set("Cache-Control", "no-store")
	token := os.Getenv("COWARDS_GO_BACKEND_INTERNAL_TOKEN")
	if strings.TrimSpace(token) == "" || subtle.ConstantTimeCompare([]byte(request.Header.Get("X-Cowards-Internal-Token")), []byte(token)) != 1 {
		writeServiceError(writer, http.StatusForbidden, "FORBIDDEN", "Forbidden.")
		return
	}
	const limit = 8192
	body, err := io.ReadAll(io.LimitReader(request.Body, limit+1))
	var input trialEvidenceRequest
	if err != nil || len(body) > limit || decodeStrictJSON(body, &input) != nil ||
		!validAuthorityIdentifier(input.SeasonID) || len(input.RevisionIDs) < 2 || len(input.RevisionIDs) > 8 || hasDuplicateStrings(input.RevisionIDs) {
		writeServiceError(writer, http.StatusBadRequest, "VALIDATION_FAILED", "Invalid scheduling request.")
		return
	}
	evaluation, err := parseCanonicalInstant(input.EvaluationInstant)
	if err != nil {
		writeServiceError(writer, http.StatusBadRequest, "VALIDATION_FAILED", "Invalid scheduling request.")
		return
	}
	ctx, cancel := context.WithTimeout(request.Context(), 5*time.Second)
	defer cancel()
	identity, err := server.resolveTrialEvidence(ctx, input, evaluation)
	if err != nil {
		writeServiceError(writer, http.StatusServiceUnavailable, "UNAVAILABLE", "Counted scheduling evidence is unavailable.")
		return
	}
	writePrivateJSONValue(writer, http.StatusOK, map[string]any{
		"compatibility":       map[string]any{"tupleId": identity.Tuple.TupleID, "tuple": identity.Tuple.Tuple},
		"authorityBundleHash": identity.AuthorityBundleHash,
		"registryGeneration":  identity.RegistryGeneration,
		"entrants":            identity.Entrants,
	})
}

var errTrialEvidenceUnavailable = errors.New("counted scheduling evidence unavailable")

func (server *LiveServer) resolveTrialEvidence(ctx context.Context, input trialEvidenceRequest, evaluation time.Time) (*goMatchSetIntegrityIdentity, error) {
	current, _, err := resolveCurrentGoSemanticAuthoritySelection(currentSemanticAuthorityGenerated())
	if err != nil || !selectedRuntimeExecutionAuthorityCoherent() || selectedStrategyRuntimeABIVersion() != current.RuntimeABIVersion ||
		server.pool == nil || server.loadAuthority == nil || server.now == nil {
		return nil, errTrialEvidenceUnavailable
	}
	authority, err := server.loadAuthority()
	if err != nil || authority == nil || authority.TrustDomain != runtimeEvidenceAuthorityProductionTrustDomain ||
		authority.CompatibilityTuple.TupleID != current.TupleID || !server.deploymentLanes.matchesAuthority(authority) {
		return nil, errTrialEvidenceUnavailable
	}
	tx, err := server.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if _, err := server.lockInstalledAuthorityReceipt(ctx, tx, authority, server.now()); err != nil {
		return nil, err
	}
	entrants, err := loadTrialEntrants(ctx, tx, input)
	if err != nil {
		return nil, err
	}
	identity, err := server.resolveCreationEvidence(ctx, tx, authority, entrants, true, evaluation)
	if err != nil {
		return nil, err
	}
	// The Season transaction fixes evaluatedAt, but a backdated request
	// must never extend a certificate's lifetime.
	now := server.now()
	for _, entrant := range identity.Entrants {
		until, err := parseCanonicalInstant(entrant.SchedulingDecision.FreshUntil)
		if err != nil || evaluation.After(now) || now.After(until) ||
			entrant.ConformanceCertificateRef == nil || entrant.ConformanceCertificateRef.CertificateVersion != current.ConformanceCertificateVersion {
			return nil, errTrialEvidenceUnavailable
		}
	}
	return identity, nil
}

// The caller holds the Season and installed-head locks through MatchSet insert.
// Read each active player's own frozen revision, without changing ownership,
// extending a lock time, or returning source or provider metadata.
func loadTrialEntrants(ctx context.Context, tx pgx.Tx, input trialEvidenceRequest) ([]map[string]any, error) {
	rows, err := tx.Query(ctx, `
		select sr.id, sr.source_hash, sr.source_bytes, sr.runtime, sr.engine_compatibility, sr.validation, sr.metadata
		  from trial_ladder_entries e
		  join trial_ladder_seasons season on season.id=e.season_id
		  join strategies s on s.id=e.strategy_id and s.owner_user_id=e.owner_user_id
		  join strategy_revisions sr on sr.id=e.strategy_revision_id and sr.strategy_id=s.id
		 where e.season_id=$1 and e.status='active' and season.status in ('open','scheduling')
		   and sr.id=any($2::text[]) and sr.locked_at is not null
		   and e.snapshot->>'strategyRevisionId'=sr.id and e.snapshot->>'ownerUserId'=s.owner_user_id
		   and e.snapshot->>'sourceHash'=sr.source_hash and e.snapshot->>'sourceBytes'=sr.source_bytes::text
		   and sr.source_bytes=octet_length(sr.source) and sr.source_hash=encode(sha256(convert_to(sr.source,'UTF8')), 'hex')
		 order by sr.id`, input.SeasonID, input.RevisionIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	entrants := make([]map[string]any, 0, len(input.RevisionIDs))
	for rows.Next() {
		var id, sourceHash string
		var sourceBytes int
		var runtime, engine, validation, metadata map[string]any
		if err := rows.Scan(&id, &sourceHash, &sourceBytes, &runtime, &engine, &validation, &metadata); err != nil {
			return nil, err
		}
		if validationStatus(validation) != "valid" || !runtimeAllowsCountedPlay(runtime, metadata, sourceHash, sourceBytes) {
			return nil, errTrialEvidenceUnavailable
		}
		entrants = append(entrants, map[string]any{
			"entrantId": id, "strategyRevisionId": id, "sourceHash": sourceHash, "sourceBytes": sourceBytes,
			"_creationRuntime": runtime, "_creationValidation": validation, "_creationMetadata": metadata,
			"engineCompatibility": engine,
		})
	}
	if rows.Err() != nil || len(entrants) != len(input.RevisionIDs) {
		return nil, errTrialEvidenceUnavailable
	}
	return entrants, nil
}
