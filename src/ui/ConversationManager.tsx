import React, { useState } from 'react';
import { View } from 'react-native';
import { confirmAsk } from './confirm';
import { Card, P, Button, Field, Badge, Row, Chip, Empty, LoadState } from './kit';
import { C } from './theme';
import { useData } from './useData';
import * as repo from '../db/repo';
import { initServices } from '../core/services';
import { emitChange } from '../core/bus';

/** Search, rename, archive, delete and file conversations under projects. */
export function ConversationManager({ current, onOpen, onClose }: { current: number | null; onOpen: (id: number) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [archived, setArchived] = useState(false);
  const [projectFilter, setProjectFilter] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [d, reload_d, err_d] = useData(async (db) => {
    const projects = await repo.listProjects(db);
    const list = q.trim() ? (await repo.searchConversations(db, q.trim())).filter((c) => !!c.archived === archived) : (await repo.listConversations(db, archived)).map((c) => ({ ...c, snippet: null as string | null }));
    return { projects, list: projectFilter == null ? list : list.filter((c) => c.project_id === projectFilter) };
  }, [q, archived, projectFilter]);

  const run = async (f: (db: Awaited<ReturnType<typeof initServices>>) => Promise<unknown>) => { await f(await initServices()); emitChange(); };
  if (!d) return <Card title="שיחות"><LoadState error={err_d} onRetry={reload_d} /></Card>;
  const pname = (id: number | null) => d.projects.find((p) => p.id === id)?.name;
  return (
    <Card title="ניהול שיחות" right={<Button small kind="ghost" title="סגירה" onPress={onClose} />}>
      <Field label="חיפוש בשיחות" value={q} onChangeText={setQ} placeholder="מילה מתוך שיחה או כותרת" />
      <Row>
        <Chip text="פעילות" active={!archived} onPress={() => setArchived(false)} />
        <Chip text="בארכיון" active={archived} onPress={() => setArchived(true)} />
        <Chip text="כל הפרויקטים" active={projectFilter == null} onPress={() => setProjectFilter(null)} />
        {d.projects.map((p) => <Chip key={p.id} text={p.name} active={projectFilter === p.id} onPress={() => setProjectFilter(p.id)} />)}
      </Row>
      {d.list.length === 0 ? <Empty text={q ? 'לא נמצאו שיחות.' : archived ? 'אין שיחות בארכיון.' : 'אין שיחות.'} /> : d.list.map((c) => (
        <View key={c.id} style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
          {editing === c.id ? (
            <Row>
              <View style={{ flex: 1 }}><Field value={title} onChangeText={setTitle} accessibilityLabel="שם חדש לשיחה" /></View>
              <Button small title="שמירה" disabled={!title.trim()} onPress={() => run(async (db) => { await repo.renameConversation(db, c.id, title.trim()); setEditing(null); })} />
            </Row>
          ) : (
            <Row style={{ justifyContent: 'space-between' }}>
              <P style={{ flex: 1, fontWeight: c.id === current ? '700' : '400' }}>{c.title}</P>
              {pname(c.project_id) ? <Badge text={pname(c.project_id)!} tone="info" /> : null}
            </Row>
          )}
          {c.snippet ? <P dim>…{c.snippet.slice(0, 120)}…</P> : null}
          <Row>
            <Button small title="פתיחה" onPress={() => { onOpen(c.id); onClose(); }} />
            <Button small kind="quiet" title="שינוי שם" onPress={() => { setEditing(c.id); setTitle(c.title); }} />
            <Button small kind="quiet" title={c.archived ? 'החזרה מהארכיון' : 'לארכיון'} onPress={() => run((db) => repo.setConversationArchived(db, c.id, !c.archived))} />
            <Button small kind="danger" title="מחיקה" onPress={async () => { if (await confirmAsk('מחיקת שיחה', `למחוק את "${c.title}" וכל ההודעות שבה? אי אפשר לבטל.`)) await run((db) => repo.deleteConversation(db, c.id)); }} />
          </Row>
          {d.projects.length ? <Row>
            <P dim>שיוך לפרויקט:</P>
            <Chip text="ללא" active={c.project_id == null} onPress={() => run((db) => repo.setConversationProject(db, c.id, null))} />
            {d.projects.map((p) => <Chip key={p.id} text={p.name} active={c.project_id === p.id} onPress={() => run((db) => repo.setConversationProject(db, c.id, p.id))} />)}
          </Row> : null}
        </View>
      ))}
    </Card>
  );
}
