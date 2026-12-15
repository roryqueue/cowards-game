import {
  spriteChoiceSchema,
  spriteLibrarySchema,
  type MatchSprites,
} from "@cowards/spec/local-sprites"
import { createDatabasePool } from "@cowards/persistence/db"
import { createCowardsLocalService } from "@cowards/service"

export { localWorkshopEnabled } from "@cowards/persistence/local-workshop"

type WorkshopReadPool = ReturnType<typeof createDatabasePool>
type WithPool = <T>(fn: (pool: WorkshopReadPool) => Promise<T>) => Promise<T>

const withDatabasePool: WithPool = async (fn) => {
  const pool = createDatabasePool()
  try {
    return await fn(pool)
  } finally {
    await pool.end()
  }
}

export const workshopReadService = createCowardsLocalService({
  withPool: withDatabasePool,
})

export const readSpriteLibrary = (owner: string) =>
  withDatabasePool(async (pool) => {
    const result = await pool.query(
      `select coalesce((select sprite_id from local_sprite_defaults where owner_id=$1),'auto') as "defaultId",
        coalesce(jsonb_agg(jsonb_build_object('id',id,'set',art) order by lower(art->>'name')), '[]') as sets
        from local_sprite_sets where owner_id=$1`,
      [owner],
    )
    return spriteLibrarySchema.parse(result.rows[0])
  })

// Resolve by locked revision, never by current default or the first game's seat.
export const readMatchSprites = (match: string): Promise<MatchSprites> =>
  withDatabasePool(async (pool) => {
    const result = await pool.query(
      `select case when m.bottom_player_id='player:workshop-local' then m.practice_sprite else b.sprite end as bottom,
              case when m.top_player_id='player:workshop-local' then m.practice_sprite else t.sprite end as top
         from local_workshop_matches m
         left join local_duels d on d.set_id=m.match_set_id
         left join local_entries b on b.event_id=d.event_id and b.revision_id=m.bottom_strategy_revision_id
         left join local_entries t on t.event_id=d.event_id and t.revision_id=m.top_strategy_revision_id
        where m.id=$1 and m.status='complete'`,
      [match],
    )
    const row = result.rows[0]
    return {
      bottom: spriteChoiceSchema.safeParse(row?.bottom).data ?? null,
      top: spriteChoiceSchema.safeParse(row?.top).data ?? null,
    }
  })
