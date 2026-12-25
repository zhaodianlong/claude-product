export async function withTransaction(pool, work) {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const result = await work(connection)
    await connection.commit()
    return result
  } catch (error) {
    try {
      await connection.rollback()
    } catch {
      /* 保留原始异常 */
    }
    throw error
  } finally {
    connection.release()
  }
}
