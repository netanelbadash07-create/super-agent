import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Card, P, Badge, Row, Button, he, statusTone } from './kit';
import { useData } from './useData';
import * as repo from '../db/repo';
import { buildPhase, BUILD_PHASE_HE, canOpenPreview, lastLogLines } from '../core/chatBuild';

/**
 * Live builder progress inside the chat that asked for the app:
 * status, the latest progress lines and a direct open button once a
 * version exists. Polls while mounted; renders nothing for a missing project.
 */
export function ChatBuildCard({ projectId }: { projectId: number }) {
  const [d] = useData(async (db) => {
    const project = await repo.getBuilderProject(db, projectId);
    if (!project) return null;
    const jobs = (await repo.listJobs(db, 50)).filter(
      (j) => j.ref_id === projectId && (j.type === 'builder_build' || j.type === 'builder_modify'),
    );
    return { project, job: jobs[0] ?? null };
  }, [projectId], 2000);
  if (!d?.project) return null;
  const { project, job } = d;
  const phase = buildPhase(project.status, job?.status);
  const lines = lastLogLines(job?.log, 3);
  return (
    <Card style={{ padding: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <P style={{ fontWeight: '700', flex: 1 }}>{project.name}</P>
        <Badge text={he(project.status)} tone={statusTone(project.status)} />
      </Row>
      <P>{BUILD_PHASE_HE[phase]}{project.current_version ? ` · גרסה ${project.current_version}` : ''}</P>
      {lines.length ? (
        <View style={{ gap: 2 }}>
          {lines.map((l, i) => <P key={i} dim>{l}</P>)}
        </View>
      ) : phase === 'queued' || phase === 'working' ? (
        <P dim>מחכה לעדכון התקדמות ראשון…</P>
      ) : null}
      {job?.error && phase === 'failed' ? <P dim>{job.error}</P> : null}
      {canOpenPreview(project.current_version) ? (
        <Button small title="לפתוח את האפליקציה" onPress={() => router.push(`/studio/${project.id}`)} />
      ) : null}
    </Card>
  );
}
