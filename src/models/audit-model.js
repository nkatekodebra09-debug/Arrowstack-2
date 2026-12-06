async function createAuditEvent(client, {
    actorUserId,
    eventType,
    entityType,
    entityId,
    metadata = {},
}) {
    await client.query(
        `INSERT INTO secure_orders.audit_events
            (actor_user_id, event_type, entity_type, entity_id, metadata)
         VALUES ($1, $2, $3, $4, $5::jsonb)`,
        [actorUserId, eventType, entityType, entityId, JSON.stringify(metadata)],
    );
}

module.exports = { createAuditEvent };
