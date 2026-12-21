-- Allow v4 on frozen Match records only. The live selection head, its
-- transition proofs and all existing rows retain their previous identities.
alter table match_sets
  drop constraint match_sets_semantic_authority_selection_exact,
  drop constraint match_sets_v1_19_semantic_authority_exact,
  add constraint match_sets_semantic_authority_selection_exact check (
    case when semantic_authority_selection_root = 'sha256:c2cc6125844b816f66fe0e2e4ba49006d8891800dd7657ef62d838bff73812d5'
      or compatibility_tuple_id = 'sha256:426e8d9d521d92fb207266d535a8c08ecfa26765c8224e0c89123ed9b6382a19'
    then (
      semantic_authority_selection_root = 'sha256:c2cc6125844b816f66fe0e2e4ba49006d8891800dd7657ef62d838bff73812d5'
      and semantic_authority_selection = '{"schemaVersion":"semantic-authority-selection-v1","semanticAuthorityKey":"runtime-v1.19","tupleId":"sha256:426e8d9d521d92fb207266d535a8c08ecfa26765c8224e0c89123ed9b6382a19","rulesVersion":"cowards-rules-v4.0.0","engineVersion":"engine-kernel-v4.0.0","runtimeAbiVersion":"strategy-runtime-abi-v1.19","chronicleVersion":"chronicle-recorder-v4.0.0","conformanceCertificateVersion":"runtime-conformance-certificate-v1.19","conformanceCorpusVersion":"v3","conformanceCorpusRoot":"sha256:06d0717a16047cace0364c94a15353e2d53b53da5e8bebef6912f9f30f3d681d","conformanceTraceVersion":"v1.37-observation-trace-v4","conformanceTraceRoot":"sha256:f9821fd2b3a5a3cb17a01b4a8050ea70c2274df04601f314a25adac6da4f428a","workshopContractVersion":"workshop-contract-v1.19","workshopContractRoot":"sha256:b455b4e44ccae14cb724c6d3e8f41e3fb8dfcdb36976d35058f859dcfc7a385d","arenaCatalogVersion":"canonical-arena-catalog-v1.37","setPolicyVersion":"canonical-set-policy-v1.37-four-condition-v1","strategyRevisionEvidencePolicy":"strategy-revision-v1.19-revalidation-v1"}'::jsonb
      and compatibility_tuple_id = semantic_authority_selection->>'tupleId'
      and compatibility_rules_version = semantic_authority_selection->>'rulesVersion'
      and compatibility_engine_version = semantic_authority_selection->>'engineVersion'
      and compatibility_runtime_abi_version = semantic_authority_selection->>'runtimeAbiVersion'
      and compatibility_chronicle_version = semantic_authority_selection->>'chronicleVersion'
      and compatibility_arena_catalog_version = semantic_authority_selection->>'arenaCatalogVersion'
      and compatibility_set_policy_version = semantic_authority_selection->>'setPolicyVersion'
    ) is true
    else
      (semantic_authority_selection is null or semantic_authority_selection_is_exact(
        semantic_authority_selection, semantic_authority_selection_root
      ))
      and (compatibility_runtime_abi_version is distinct from 'strategy-runtime-abi-v1.19'
        or semantic_authority_selection_root = 'sha256:17954660f17c83e60e5d7df0b589cd89cf6b00eba4d4963e2d4bf43bc71c6ea2')
    end
  ) not valid;

alter table matches
  drop constraint matches_semantic_authority_selection_root_exact,
  drop constraint matches_v1_19_semantic_authority_exact,
  add constraint matches_semantic_authority_selection_root_exact check (
    semantic_authority_selection_root is null or
    (successor_scenario_id is null and
      semantic_authority_selection_root = 'sha256:fd2cc24a345c0cb94dde9966262f128c663a4430022574729eb4a902177c4b5a') or
    semantic_authority_selection_root in (
      'sha256:17954660f17c83e60e5d7df0b589cd89cf6b00eba4d4963e2d4bf43bc71c6ea2',
      'sha256:c2cc6125844b816f66fe0e2e4ba49006d8891800dd7657ef62d838bff73812d5'
    )
  ) not valid;

alter table match_jobs
  drop constraint match_jobs_semantic_authority_selection_root_exact,
  add constraint match_jobs_semantic_authority_selection_root_exact check (
    semantic_authority_selection_root is null or
    semantic_authority_selection_root in (
      'sha256:fd2cc24a345c0cb94dde9966262f128c663a4430022574729eb4a902177c4b5a',
      'sha256:17954660f17c83e60e5d7df0b589cd89cf6b00eba4d4963e2d4bf43bc71c6ea2',
      'sha256:c2cc6125844b816f66fe0e2e4ba49006d8891800dd7657ef62d838bff73812d5'
    )
  ) not valid;
