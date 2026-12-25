import { dateStringsBetween, localDateOf, resolveRange } from '../utils/datetime.js'
import { mapRecordRow, mapUserRow, toIso, toNumber } from '../utils/serialize.js'

export function createDashboardService({ pool, timezone }) {
  /**
   * 总览 / 分析页共用：按本地日期范围 [from, to] 实时统计（默认最近 30 天），只统计支出，不含收入。
   */
  async function overview(query = {}) {
    const range = resolveRange(query, timezone, { defaultDays: 30 })

    const [[totalUserRow], [newUserRow], [activeUserRow], [summaryRow]] = await Promise.all([
      pool.execute('SELECT COUNT(*) AS cnt FROM v_ledger_users'),
      pool.execute(
        'SELECT COUNT(*) AS cnt FROM v_ledger_users WHERE created_at >= ? AND created_at < ?',
        [range.startUtc, range.endUtcExclusive],
      ),
      pool.execute(
        'SELECT COUNT(*) AS cnt FROM v_ledger_users WHERE last_login_at >= ? AND last_login_at < ?',
        [range.startUtc, range.endUtcExclusive],
      ),
      pool.execute(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS total_cents,
                COUNT(DISTINCT user_id) AS billing_users
           FROM v_ledger_record_detail
          WHERE spend_date >= ? AND spend_date <= ?`,
        [range.from, range.to],
      ),
    ])

    const totalUsers = toNumber(totalUserRow[0].cnt)
    const newUsers = toNumber(newUserRow[0].cnt)
    const activeUsers = toNumber(activeUserRow[0].cnt)
    const recordCount = toNumber(summaryRow[0].cnt)
    const totalExpenseCents = toNumber(summaryRow[0].total_cents)
    const usersWithRecords = toNumber(summaryRow[0].billing_users)

    const [maxDayRows] = await pool.execute(
      `SELECT DATE_FORMAT(spend_date, '%Y-%m-%d') AS date, SUM(amount) AS total_cents
         FROM v_ledger_record_detail
        WHERE spend_date >= ? AND spend_date <= ?
        GROUP BY spend_date
        ORDER BY SUM(amount) DESC, spend_date DESC
        LIMIT 1`,
      [range.from, range.to],
    )
    const maxExpenseDay = maxDayRows[0]
      ? { date: maxDayRows[0].date, totalCents: toNumber(maxDayRows[0].total_cents) }
      : null

    // 用户增长：取出范围内注册的用户，再按业务时区分日聚合（用户数规模远小于账单数）
    const [userCreatedRows] = await pool.execute(
      'SELECT created_at FROM v_ledger_users WHERE created_at >= ? AND created_at < ?',
      [range.startUtc, range.endUtcExclusive],
    )
    const newUsersByDate = new Map()
    for (const row of userCreatedRows) {
      const date = localDateOf(row.created_at, timezone)
      if (date) newUsersByDate.set(date, (newUsersByDate.get(date) ?? 0) + 1)
    }

    const [expenseRows] = await pool.execute(
      `SELECT DATE_FORMAT(spend_date, '%Y-%m-%d') AS date, COUNT(*) AS cnt, SUM(amount) AS total_cents
         FROM v_ledger_record_detail
        WHERE spend_date >= ? AND spend_date <= ?
        GROUP BY spend_date
        ORDER BY spend_date ASC`,
      [range.from, range.to],
    )
    const expenseByDate = new Map(
      expenseRows.map((row) => [
        row.date,
        { totalCents: toNumber(row.total_cents), count: toNumber(row.cnt) },
      ]),
    )

    const dateList = dateStringsBetween(range.from, range.to, timezone)
    const userTrend = dateList.map((date) => ({
      date,
      count: newUsersByDate.get(date) ?? 0,
    }))
    const expenseTrend = dateList.map((date) => ({
      date,
      totalCents: expenseByDate.get(date)?.totalCents ?? 0,
      count: expenseByDate.get(date)?.count ?? 0,
    }))

    const [categoryRows] = await pool.execute(
      `SELECT category_id, category_name, category_icon, category_color,
              COUNT(*) AS cnt, SUM(amount) AS total_cents
         FROM v_ledger_record_detail
        WHERE spend_date >= ? AND spend_date <= ?
        GROUP BY category_id, category_name, category_icon, category_color
        ORDER BY SUM(amount) DESC, category_name ASC
        LIMIT 10`,
      [range.from, range.to],
    )
    const topCategories = categoryRows.map((row) => {
      const categoryTotal = toNumber(row.total_cents)
      return {
        categoryId: row.category_id,
        name: row.category_name ?? '未知分类',
        icon: row.category_icon ?? null,
        color: row.category_color ?? null,
        totalCents: categoryTotal,
        count: toNumber(row.cnt),
        percentage: totalExpenseCents > 0 ? (categoryTotal / totalExpenseCents) * 100 : 0,
      }
    })

    const [userTotals] = await pool.execute(
      `SELECT user_id, account, COUNT(*) AS cnt, SUM(amount) AS total_cents
         FROM v_ledger_record_detail
        WHERE spend_date >= ? AND spend_date <= ?
        GROUP BY user_id, account
        ORDER BY SUM(amount) DESC, user_id ASC
        LIMIT 10`,
      [range.from, range.to],
    )
    const topUsers = userTotals.map((row) => ({
      userId: String(row.user_id),
      account: row.account,
      totalCents: toNumber(row.total_cents),
      count: toNumber(row.cnt),
    }))

    const [recentUserRows] = await pool.execute(
      `SELECT id, account, created_at, updated_at, last_login_at
         FROM v_ledger_users
        ORDER BY created_at DESC, id DESC
        LIMIT 5`,
    )
    const [recentRecordRows] = await pool.execute(
      `SELECT r.user_id, r.account, r.id, r.amount, r.category_id,
              r.category_name, r.category_icon, r.category_color,
              DATE_FORMAT(r.spend_date, '%Y-%m-%d') AS spend_date,
              TIME_FORMAT(r.record_time, '%H:%i') AS record_time,
              r.note, r.payment, r.created_at, r.updated_at
         FROM v_ledger_record_detail r
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT 6`,
    )

    return {
      range: { from: range.from, to: range.to },
      metrics: {
        totalUsers,
        newUsers,
        activeUsers,
        usersWithRecords,
        totalExpenseCents,
        recordCount,
        avgPerRecordCents: recordCount > 0 ? Math.round(totalExpenseCents / recordCount) : 0,
        avgPerUserCents: totalUsers > 0 ? Math.round(totalExpenseCents / totalUsers) : 0,
        avgPerBillingUserCents:
          usersWithRecords > 0 ? Math.round(totalExpenseCents / usersWithRecords) : 0,
        maxExpenseDay,
      },
      userTrend,
      expenseTrend,
      topCategories,
      topUsers,
      recentUsers: recentUserRows.map((row) => mapUserRow(row)),
      recentRecords: recentRecordRows.map((row) => mapRecordRow(row)),
    }
  }

  return { overview }
}
