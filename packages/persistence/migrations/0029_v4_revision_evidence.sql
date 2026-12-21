-- Retain immutable evidence for earlier executions. Admission still requires
-- an exact tuple match and the existing review and authority gates.
alter table strategy_revision_v1_19_revalidations
  drop constraint strategy_revision_v1_19_revalidations_semantic_tuple_id_check,
  add constraint strategy_revision_v1_19_revalidations_semantic_tuple_id_check
    check (semantic_tuple_id in (
      'sha256:37c9a07425d454c74859112debcc3ef362d43e80d5767560d9bde28a3c8d5e73',
      'sha256:426e8d9d521d92fb207266d535a8c08ecfa26765c8224e0c89123ed9b6382a19'
    ));
