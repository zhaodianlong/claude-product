export function createRecordController({ recordService }) {
  async function list(req, res) {
    const data = await recordService.listRecords(req.auth.userId, req.query.month)
    res.status(200).json({ data })
  }

  async function get(req, res) {
    const record = await recordService.getRecord(req.auth.userId, req.params.id)
    res.status(200).json({ data: { record } })
  }

  async function create(req, res) {
    const record = await recordService.createRecord(req.auth.userId, req.body)
    res.status(201).json({ data: { record } })
  }

  async function update(req, res) {
    const record = await recordService.updateRecord(req.auth.userId, req.params.id, req.body)
    res.status(200).json({ data: { record } })
  }

  async function remove(req, res) {
    const result = await recordService.deleteRecord(req.auth.userId, req.params.id)
    res.status(200).json({ data: result })
  }

  return { list, get, create, update, remove }
}
