/** 在单个数据库连接上执行事务，异常时回滚并释放连接 */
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
      /* 回滚失败时保留原始异常 */
    }
    throw error
  } finally {
    connection.release()
  }
}
