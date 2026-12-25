import type pg from 'pg';

export interface ChatQueryable {
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: T[] }>;
}

export interface ChatMessageRow {
  id: number;
  name: string;
  text: string;
  createdAt: Date;
}

export interface PublicChatMessage {
  id: number;
  name: string;
  text: string;
  createdAt: string;
}

export function toPublicChatMessage(row: ChatMessageRow): PublicChatMessage {
  return {
    id: row.id,
    name: row.name,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function insertChatMessage(
  db: ChatQueryable,
  input: { matchId: string; userId: number; text: string },
): Promise<ChatMessageRow> {
  const result = await db.query<ChatMessageRow>(
    `
    WITH inserted AS (
      INSERT INTO chat_messages (match_id, user_id, text)
      VALUES ($1, $2, $3)
      RETURNING id, user_id, text, created_at
    )
    SELECT
      i.id,
      u.name,
      i.text,
      i.created_at AS "createdAt"
    FROM inserted i
    JOIN users u ON u.id = i.user_id
    `,
    [input.matchId, input.userId, input.text],
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to insert chat message');
  }
  return row;
}

export async function listRecentChatMessages(
  db: ChatQueryable,
  matchId: string,
  limit = 50,
): Promise<ChatMessageRow[]> {
  const result = await db.query<ChatMessageRow>(
    `
    SELECT id, name, text, "createdAt"
    FROM (
      SELECT
        c.id,
        u.name,
        c.text,
        c.created_at AS "createdAt"
      FROM chat_messages c
      JOIN users u ON u.id = c.user_id
      WHERE c.match_id = $1
      ORDER BY c.id DESC
      LIMIT $2
    ) recent
    ORDER BY id ASC
    `,
    [matchId, limit],
  );
  return result.rows;
}
