import { getZonedNow, resolveMonth } from '../utils/datetime.js'

/**
 * 统计页月度数据：
 * - 月度汇总（总支出、笔数、日均、今日支出、最高单日）
 * - 分类占比（按金额倒序，金额相同按分类顺序）
 * - 每日趋势（1 日到月末完整序列，没有支出的日期为 0）
 */
export function createStatsService({ pool, timezone }) {
  async function getMonthlyStats(userId, monthInput) {
    const now = getZonedNow(timezone)
    const range = resolveMonth(monthInput, now)

    const [summaryRows] = await pool.execute(
      `SELECT
         COALESCE(SUM(amount), 0) AS total_cents,
         COUNT(*) AS record_count,
         COALESCE(SUM(CASE WHEN spend_date = ? THEN amount ELSE 0 END), 0) AS today_cents
       FROM records
       WHERE user_id = ? AND spend_date >= ? AND spend_date < ?`,
      [now.date, userId, range.startDate, range.endDate],
    )
    const totalCents = Number(summaryRows[0].total_cents)
    const count = Number(summaryRows[0].record_count)
    const todayTotalCents = Number(summaryRows[0].today_cents)

    // 当前月按已过天数（含今天）取平均，过去月份按整月天数
    const divisorDays = range.isCurrentMonth ? now.day : range.daysInMonth
    const avgCents = totalCents === 0 ? 0 : Math.round(totalCents / divisorDays)

    const [categoryRows] = await pool.execute(
      `SELECT
         c.id, c.name, c.icon, c.color, c.sort_order, c.is_preset,
         SUM(r.amount) AS total_cents
       FROM records r
       JOIN categories c ON c.user_id = r.user_id AND c.id = r.category_id
       WHERE r.user_id = ? AND r.spend_date >= ? AND r.spend_date < ?
       GROUP BY c.id, c.name, c.icon, c.color, c.sort_order, c.is_preset
       ORDER BY SUM(r.amount) DESC, c.sort_order ASC`,
      [userId, range.startDate, range.endDate],
    )

    const categories = categoryRows.map((row) => {
      const categoryTotal = Number(row.total_cents)
      return {
        category: {
          id: row.id,
          name: row.name,
          icon: row.icon,
          color: row.color,
          order: Number(row.sort_order),
          preset: Boolean(row.is_preset),
        },
        totalCents: categoryTotal,
        percentage: totalCents > 0 ? (categoryTotal / totalCents) * 100 : 0,
      }
    })

    const [dailyRows] = await pool.execute(
      `SELECT DATE_FORMAT(spend_date, '%Y-%m-%d') AS spend_date, SUM(amount) AS total_cents
       FROM records
       WHERE user_id = ? AND spend_date >= ? AND spend_date < ?
       GROUP BY spend_date
       ORDER BY spend_date ASC`,
      [userId, range.startDate, range.endDate],
    )

    const totalsByDay = new Map(
      dailyRows.map((row) => [Number(row.spend_date.slice(8, 10)), Number(row.total_cents)]),
    )
    const dailyTrend = []
    let maxDay = null

    for (let day = 1; day <= range.daysInMonth; day++) {
      const date = `${range.month}-${String(day).padStart(2, '0')}`
      const dayTotalCents = totalsByDay.get(day) ?? 0
      dailyTrend.push({ day, date, totalCents: dayTotalCents })

      // 金额相同取日期较晚的一天，与前端规则一致
      if (
        dayTotalCents > 0 &&
        (!maxDay ||
          dayTotalCents > maxDay.totalCents ||
          (dayTotalCents === maxDay.totalCents && date > maxDay.date))
      ) {
        maxDay = { date, totalCents: dayTotalCents }
      }
    }

    return {
      month: range.month,
      isCurrentMonth: range.isCurrentMonth,
      daysInMonth: range.daysInMonth,
      summary: {
        totalCents,
        count,
        avgCents,
        todayTotalCents,
        maxDay,
      },
      categories,
      dailyTrend,
    }
  }

  return { getMonthlyStats }
}
