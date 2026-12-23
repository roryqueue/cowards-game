# Private Atlas recovery

The December 22, 2026 archive preserves the board design and review history, the approved allocation, the calibrated pool and its read-only snapshot. It excludes the local compiled guest. Its C source is included. This encrypted backup is separate from any event commitment. Only the operator should have the key or access to the restored files.

Use a fresh private checkout with Node 24 and tar with XZ support. Keep the key on the operator machine. Pass the path to the binary key file as the only argument.

```sh
node .planning/atlas/restore.mjs /absolute/path/to/operator-key
```

The archive uses AES-256-GCM with a 12-byte nonce followed by ciphertext and a 16-byte tag. Recovery verifies the archive and authenticates it in memory before extracting. It refuses an existing `.strategy-lab` directory. If extraction fails, retry in another fresh checkout. Never replace a running event.

Read the restored `Board-lock.md` in the final board review and run its checks before preparing an event. Keep all restored material, including the order, backup key and trial evidence, out of author workspaces, exports and Git. A new event needs its own identity, private store and roster-specific commitment.
