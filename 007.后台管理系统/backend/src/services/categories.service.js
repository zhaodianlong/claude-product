import { resolveRange } from '../utils/datetime.js'
import { toNumber } from '../utils/serialize.js'

export function createCategoriesService({ pool, timezone }) {
  /**
   * 分类使用情况：按 [from, to]（默认最近 30 天）统计。
   * 同名/同 id 的内置分类在不同用户间合并成一行；ownerCount 是拥有该分类的用户数，
   * usedByUsers 是时间范围内实际用该分类记过账的用户数。
   */
  async function usage(query = {}) {
    const range = resolveRange(query, timezone, { defaultDays: 30 })

    const [rows] = await pool.execute(
      `SELECT c.id AS category_id, c.name, c.icon, c.color, c.is_preset,
              COUNT(DISTINCT c.user_id) AS owner_count,
              COUNT(DISTINCT r.user_id) AS used_by_users,
              COUNT(r.id) AS record_count,
              COALESCE(SUM(r.amount), 0) AS total_cents
         FROM v_ledger_categories c
         LEFT JOIN v_ledger_record_detail r
           ON r.user_id = c.user_id
          AND r.category_id = c.id
          AND r.spend_date >= ?
          AND r.spend_date <= ?
        GROUP BY c.id, c.name, c.icon, c.color, c.is_preset
        ORDER BY total_cents DESC, record_count DESC, c.name ASC`,
      [range.from, range.to],
    )

    return {
      range: { from: range.from, to: range.to },
      items: rows.map((row) => ({
        categoryId: row.category_id,
        name: row.name,
        icon: row.icon ?? null,
        color: row.color ?? null,
        preset: toNumber(row.is_preset) === 1,
        ownerCount: toNumber(row.owner_count),
        usedByUsers: toNumber(row.used_by_users),
        recordCount: toNumber(row.record_count),
        totalCents: toNumber(row.total_cents),
      })),
    }
  }

  /**
   * 分类筛选选项（所有管理员可读）：按分类 ID 合并所有用户的分类，供账单明细筛选下拉使用。
   * 同名预设 ID 天然一致；自定义分类以拥有用户数最多的名称为准（ANY_VALUE 取值仅作展示）。
   */
  async function options() {
    const [rows] = await pool.execute(
      `SELECT id, ANY_VALUE(name) AS name, ANY_VALUE(icon) AS icon, ANY_VALUE(color) AS color,
              MAX(is_preset) AS is_preset, COUNT(DISTINCT user_id) AS owner_count
         FROM v_ledger_categories
        GROUP BY id
        ORDER BY is_preset DESC, owner_count DESC, name ASC
        LIMIT 300`,
    )
    return {
      items: rows.map((row) => ({
        categoryId: row.id,
        name: row.name,
        icon: row.icon ?? null,
        color: row.color ?? null,
        preset: toNumber(row.is_preset) === 1,
        ownerCount: toNumber(row.owner_count),
      })),
    }
  }

  return { usage, options }
}
