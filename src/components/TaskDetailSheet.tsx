import { statusStyle } from '@/src/components/TaskItem';
import { useMyRole } from '@/src/hooks/useMyRole';
import { EVIDENCE_BUCKET } from '@/src/lib/storage';
import { supabase } from '@/src/lib/supabase';
import { T } from '@/src/theme/tokens';
import { canReviewTask, canWorkerCompleteTask, canWorkerTakeTask, getTaskStatusLabel, shouldShowOverdueBadge } from '@/src/utils/taskHelpers';
import { Feather } from '@expo/vector-icons';
import { decode } from 'base64-arraybuffer';
import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Image, Linking, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { UiTask } from './TaskItem';

const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp'];
function isImagePath(path: string): boolean {
  const ext = path.split('.').pop()?.toLowerCase();
  return !!ext && IMAGE_EXT.includes(ext);
}

const sectionHeader = {
  fontSize: 11,
  fontWeight: '700' as const,
  color: T.primary,
  letterSpacing: 1,
  marginBottom: 10,
};
const labelStyle = { fontSize: 12, color: T.mutedFg, marginBottom: 4 };
const valueStyle = { fontSize: 15, color: T.foreground, fontWeight: '600' as const };

function formatDateLong(iso: string | null | undefined, locale: string) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const map: Record<string, string> = { de: 'de-DE', en: 'en-US' };
  return d.toLocaleDateString(map[locale] ?? 'de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const WEEKDAY_NAMES_DE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const WEEKDAY_NAMES_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function recurrenceLabel(
  repeat: string | null | undefined,
  repeatRule: { interval: number; unit: string; weekdays?: number[]; until?: string | null } | null | undefined,
  t: (k: string) => string,
  lng: string
): string {
  if (repeatRule?.unit) {
    const u = t(`createTask.recurrenceUnit.${repeatRule.unit}`);
    const part = `${repeatRule.interval} ${u}`;
    const days =
      repeatRule.unit === 'week' &&
      repeatRule.weekdays &&
      repeatRule.weekdays.length > 0
        ? (lng === 'de' ? WEEKDAY_NAMES_DE : WEEKDAY_NAMES_EN)
            .filter((_, i) => repeatRule.weekdays!.includes(i))
            .join(', ')
        : '';
    const until = repeatRule.until ? ` ${t('createTask.repeatUntil')} ${repeatRule.until}` : '';
    return days ? `${part} (${days})${until}` : `${part}${until}`;
  }
  if (!repeat || repeat === 'none') return t('createTask.recurrenceNone');
  const key: Record<string, string> = { daily: 'recurrenceDaily', weekly: 'recurrenceWeekly', monthly: 'recurrenceMonthly' };
  return t(`createTask.${key[repeat] ?? 'recurrenceNone'}`);
}

type EvidenceRow = {
  id: string;
  task_id: string;
  file_path: string;
  uploaded_by: string;
  note: string | null;
  created_at: string;
};

type ChecklistRow = { id: string; title: string; is_done: boolean; sort_order: number };

export function TaskDetailSheet({
  visible,
  task,
  onClose,
  onTake,
  onComplete,
  onApprove,
  onReject,
  onEdit,
  mode = 'action',
  evidenceRefreshKey = 0,
}: {
  visible: boolean;
  task: UiTask | null;
  onClose: () => void;
  onTake: (task: UiTask) => void;
  onComplete: (task: UiTask, actualMinutes?: number) => void;
  onApprove: (task: UiTask) => void;
  onReject: (task: UiTask, reason: string) => void;
  onEdit?: (task: UiTask) => void;
  mode?: 'action' | 'readonly';
  evidenceRefreshKey?: number;
}) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const isOpen = visible && !!task;

  const { isAdmin, isManager, isWorker } = useMyRole();
  const canReview = isAdmin || isManager;
  const allowActions = mode === 'action';

  const [showEvidenceAfterComplete, setShowEvidenceAfterComplete] = useState(false);
  const [userWantsToUploadEvidence, setUserWantsToUploadEvidence] = useState(false);
  const [workerAddingEvidenceBeforeComplete, setWorkerAddingEvidenceBeforeComplete] = useState(false);

  // Worker actions
  const canTake = allowActions && !!task && isWorker && canWorkerTakeTask(task);
  const canCompleteTask = allowActions && !!task && isWorker && canWorkerCompleteTask(task);
  const canRetry = allowActions && !!task && isWorker && task.statusKey === 'rejected';
  const showEvidencePrompt =
    allowActions &&
    !!task &&
    isWorker &&
    task.statusKey === 'completed' &&
    showEvidenceAfterComplete;
  const canUploadEvidence =
    (showEvidencePrompt && userWantsToUploadEvidence) ||
    (!!task && isWorker && canWorkerCompleteTask(task) && workerAddingEvidenceBeforeComplete);

  // Admin/Manager actions
  const canApproveReject = allowActions && !!task && canReview && canReviewTask(task);
  const canEdit =
    allowActions && !!task && canReview && task.statusKey !== 'completed' && task.statusKey !== 'approved';

  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [actualMinutesInput, setActualMinutesInput] = useState('');

  const [adminEvidences, setAdminEvidences] = useState<EvidenceRow[]>([]);
  const [workerEvidences, setWorkerEvidences] = useState<EvidenceRow[]>([]);
  const [evidenceSignedUrls, setEvidenceSignedUrls] = useState<Record<string, string>>({});
  const [evidenceImageFailed, setEvidenceImageFailed] = useState<Record<string, boolean>>({});
  const [checklist, setChecklist] = useState<ChecklistRow[]>([]);
  const [totalMinutes, setTotalMinutes] = useState<number>(0);
  const [loadingExtra, setLoadingExtra] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (!visible || !task) {
      setWorkerAddingEvidenceBeforeComplete(false);
    }
  }, [visible, task?.id]);

  const loadEvidence = useCallback(async (taskId: string, startedAt: string | null | undefined) => {
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id ?? null;
    setCurrentUserId(userId);

    const { data } = await supabase
      .from('task_evidence')
      .select('id,task_id,file_path,uploaded_by,note,created_at')
      .eq('task_id', taskId)
      .order('created_at', { ascending: true });
    const list = (data as EvidenceRow[]) ?? [];
    
    // Separar evidencias del admin (antes de started_at) y del worker (después de started_at)
    const startedAtDate = startedAt ? new Date(startedAt) : null;
    const adminEvs: EvidenceRow[] = [];
    const workerEvs: EvidenceRow[] = [];
    
    for (const ev of list) {
      const evDate = new Date(ev.created_at);
      if (startedAtDate && evDate >= startedAtDate) {
        workerEvs.push(ev);
      } else {
        adminEvs.push(ev);
      }
    }
    
    setAdminEvidences(adminEvs);
    setWorkerEvidences(workerEvs);
    
    const allEvidences = [...adminEvs, ...workerEvs];
    if (allEvidences.length === 0) {
      setEvidenceSignedUrls({});
      return;
    }
    const urlResults = await Promise.all(
      allEvidences.map((ev) => supabase.storage.from(EVIDENCE_BUCKET).createSignedUrl(ev.file_path, 60 * 10))
    );
    const urls: Record<string, string> = {};
    for (let i = 0; i < allEvidences.length; i++) {
      const ev = allEvidences[i];
      const r = urlResults[i];
      if (r?.data?.signedUrl) {
        urls[ev.id] = r.data.signedUrl;
      } else {
        const { data: publicData } = supabase.storage.from(EVIDENCE_BUCKET).getPublicUrl(ev.file_path);
        if (publicData?.publicUrl) urls[ev.id] = publicData.publicUrl;
      }
    }
    setEvidenceSignedUrls(urls);
    setEvidenceImageFailed({});
  }, []);

  const loadChecklistAndTime = useCallback(async (taskId: string) => {
    const [checkRes, timeRes] = await Promise.all([
      supabase.from('task_checklist_items').select('id,title,is_done,sort_order').eq('task_id', taskId).order('sort_order'),
      supabase.from('task_time_entries').select('minutes').eq('task_id', taskId),
    ]);
    setChecklist((checkRes.data as ChecklistRow[]) ?? []);
    const entries = (timeRes.data ?? []) as { minutes: number }[];
    setTotalMinutes(entries.reduce((sum, e) => sum + (e.minutes ?? 0), 0));
  }, []);

  useEffect(() => {
    if (!task?.id || !visible) return;
    setLoadingExtra(true);
    Promise.all([loadEvidence(task.id, task.startedAt), loadChecklistAndTime(task.id)]).then(() => setLoadingExtra(false));
  }, [task?.id, task?.startedAt, visible, evidenceRefreshKey, loadEvidence, loadChecklistAndTime]);

  // Reset scroll y estado de evidencia al abrir el detalle
  useEffect(() => {
    if (visible && task) {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      setShowEvidenceAfterComplete(false);
      setUserWantsToUploadEvidence(false);
    }
  }, [visible, task?.id]);

  const uploadEvidenceFile = async (uri: string, fileName: string | undefined, mimeType: string | undefined) => {
    if (!task) return;
    const ext = (fileName?.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
    const filePath = `tasks/${task.id}/${Crypto.randomUUID()}.${ext}`;
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
    const arrayBuffer = decode(base64);
    const contentType = mimeType || 'application/octet-stream';
    const { error: uploadErr } = await supabase.storage.from(EVIDENCE_BUCKET).upload(filePath, arrayBuffer, { contentType, upsert: false });
    if (uploadErr) {
      Alert.alert('', uploadErr.message || t('taskDetail.uploadError'));
      return;
    }
    const { error: rpcErr } = await supabase.rpc('add_task_evidence', { p_task_id: task.id, p_file_path: filePath, p_note: null });
    if (rpcErr) {
      const { data: { user } } = await supabase.auth.getUser();
      const { error: insertErr } = await supabase.from('task_evidence').insert({ task_id: task.id, file_path: filePath, uploaded_by: user?.id, note: null });
      if (insertErr) {
        Alert.alert('', insertErr.message || t('taskDetail.uploadError'));
        return;
      }
    }
    await loadEvidence(task.id, task.startedAt);
    setShowEvidenceAfterComplete(false);
  };

  const handlePickImageFromGallery = async () => {
    if (!task) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('', t('createTask.photoPermission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'] as any,
      quality: 0.85,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    const ext = (asset.uri.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const fileName = asset.fileName ?? `image.${ext}`;
    await uploadEvidenceFile(asset.uri, fileName, contentType);
  };

  const handleTakePhoto = async () => {
    if (!task) return;
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('', t('taskDetail.cameraPermission'));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'] as any,
      quality: 0.85,
      allowsEditing: false,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    const ext = (asset.uri.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const fileName = asset.fileName ?? `photo.${ext}`;
    await uploadEvidenceFile(asset.uri, fileName, contentType);
  };

  const handleUploadFile = async () => {
    if (!task) return;
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      await uploadEvidenceFile(asset.uri, asset.name ?? undefined, asset.mimeType ?? undefined);
    } catch (e) {
      console.log('document picker error', e);
      Alert.alert('', t('taskDetail.uploadError'));
    }
  };

  const openEvidence = async (ev: EvidenceRow) => {
    const url = evidenceSignedUrls[ev.id];
    if (url) {
      Linking.openURL(url);
      return;
    }
    const { data, error } = await supabase.storage.from(EVIDENCE_BUCKET).createSignedUrl(ev.file_path, 60 * 10);
    if (!error && data?.signedUrl) Linking.openURL(data.signedUrl);
  };

  const handleTakePress = () => {
    if (!task) return;
    onTake(task);
  };

  const getActualMinutes = (): number | undefined => {
    const raw = actualMinutesInput.trim();
    if (!raw) return undefined;
    const mins = parseInt(raw, 10);
    return (isNaN(mins) || mins < 0) ? undefined : mins;
  };

  const handleCompletePress = () => {
    if (!task) return;
    const mins = getActualMinutes();
    if (mins !== undefined && (isNaN(mins) || mins < 0)) {
      Alert.alert('', t('createTask.error'));
      return;
    }
    Alert.alert(
      t('taskDetail.completeDialogTitle'),
      '',
      [
        {
          text: t('taskDetail.completeWithoutEvidence'),
          onPress: () => {
            setShowEvidenceAfterComplete(true);
            onComplete(task, mins);
            onClose();
          },
        },
        {
          text: t('taskDetail.completeWithEvidence'),
          onPress: () => setWorkerAddingEvidenceBeforeComplete(true),
        },
        { text: t('taskDetail.cancel'), style: 'cancel' },
      ]
    );
  };

  const handleCompleteAndSendPress = () => {
    if (!task) return;
    const mins = getActualMinutes();
    if (mins !== undefined && (isNaN(mins) || mins < 0)) {
      Alert.alert('', t('createTask.error'));
      return;
    }
    setWorkerAddingEvidenceBeforeComplete(false);
    setShowEvidenceAfterComplete(true);
    onComplete(task, mins);
    onClose();
  };

  const handleApprovePress = () => {
    if (!task) return;
    onApprove(task);
  };

  const handleRejectPress = () => {
    if (!task) return;
    setRejectModalOpen(true);
    setRejectReason('');
  };

  const handleRejectConfirm = () => {
    if (!task) return;
    const reason = rejectReason.trim();
    if (!reason) {
      Alert.alert('', t('taskDetail.reviewReasonPlaceholder'));
      return;
    }
    onReject(task, reason);
    setRejectModalOpen(false);
    setRejectReason('');
  };

  const handleRetryPress = () => {
    if (!task) return;
    onTake(task);
  };

  const [creatingNext, setCreatingNext] = useState(false);
  const handleCreateNextOccurrence = async () => {
    if (!task) return;
    setCreatingNext(true);
    const { data, error } = await supabase.rpc('create_next_recurrence', { p_task_id: task.id });
    setCreatingNext(false);
    if (error) {
      Alert.alert('', error.message || t('createTask.error'));
      return;
    }
    Alert.alert('', t('taskDetail.nextOccurrenceCreated'));
    onClose();
  };

  const canCreateNextOccurrence =
    allowActions &&
    !!task &&
    canReview &&
    task.statusKey === 'approved' &&
    ((!!task.repeat &&
      task.repeat !== 'none' &&
      ['daily', 'weekly', 'monthly'].includes(task.repeat)) ||
      !!task.repeatRule?.unit);

  if (!task) return null;

  return (
    <Modal visible={isOpen} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: T.background, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <View style={{ flex: 1, minHeight: 0, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 }}>
          <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 999, backgroundColor: T.border, marginBottom: 12 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Text style={{ fontSize: 20, fontWeight: '800', color: T.foreground, flex: 1 }} numberOfLines={2}>
              {task.title}
            </Text>
            <Pressable onPress={onClose} style={{ padding: 6 }}>
              <Feather name="x" size={24} color={T.mutedFg} />
            </Pressable>
          </View>

          <ScrollView
            ref={scrollRef}
            style={{ flex: 1, minHeight: 0 }}
            contentContainerStyle={{ paddingBottom: 32 }}
            showsVerticalScrollIndicator={true}
            bounces={true}
            alwaysBounceVertical={true}
            nestedScrollEnabled={true}
            keyboardShouldPersistTaps="handled"
          >
              {/* GRUNDDATEN */}
              <View style={{ marginTop: 16 }}>
                <Text style={sectionHeader}>{t('createTask.grunddaten')}</Text>
                <View style={{ backgroundColor: T.muted, borderRadius: 12, padding: 14, gap: 12 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={labelStyle}>{t('taskDetail.category')}</Text>
                    <Text style={valueStyle}>{task.category}</Text>
                  </View>
                  {task.project && (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={labelStyle}>{t('taskDetail.project')}</Text>
                      <Text style={valueStyle}>{task.project}</Text>
                    </View>
                  )}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={labelStyle}>{t('taskDetail.assignee')}</Text>
                    <Text style={valueStyle}>{task.assigneeName}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={labelStyle}>{t('taskDetail.due')}</Text>
                    <Text style={valueStyle}>{formatDateLong(task.dueDate, i18n.language)}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={labelStyle}>{t('taskDetail.recurrence')}</Text>
                    <Text style={valueStyle}>{recurrenceLabel(task.repeat ?? null, task.repeatRule ?? null, t, i18n.language)}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={labelStyle}>{t('taskDetail.planned')}</Text>
                    <Text style={valueStyle}>{task.plannedHours ? `${task.plannedHours}h` : '—'}</Text>
                  </View>
                  {task.actualMinutes !== null && task.actualMinutes !== undefined && (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={labelStyle}>{t('taskDetail.actual')}</Text>
                      <Text style={valueStyle}>{Math.round((task.actualMinutes / 60) * 2) / 2}h</Text>
                    </View>
                  )}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={labelStyle}>{t('taskDetail.statusLabel')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      {shouldShowOverdueBadge(task, task.wasLate) && (
                        <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#FCA5A5' }}>
                          <Text style={{ fontSize: 11, color: '#DC2626', fontWeight: '600' }}>{t('task.overdue')}</Text>
                        </View>
                      )}
                      <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: statusStyle(task.statusKey).bg, borderWidth: 1, borderColor: statusStyle(task.statusKey).bd }}>
                        <Text style={{ fontWeight: '700', color: statusStyle(task.statusKey).fg }}>{getTaskStatusLabel(task.statusKey, t)}</Text>
                      </View>
                    </View>
                  </View>
                  {task.statusKey === 'rejected' && task.rejectionReason && (
                    <View style={{ marginTop: 8, padding: 12, backgroundColor: '#FEE2E2', borderRadius: 8, borderWidth: 1, borderColor: '#FCA5A5' }}>
                      <Text style={{ fontSize: 12, color: T.mutedFg, marginBottom: 4, fontWeight: '600' }}>{t('taskDetail.reviewReason')}</Text>
                      <Text style={{ fontSize: 14, color: '#DC2626' }}>{task.rejectionReason}</Text>
                    </View>
                  )}
                  {task.statusKey === 'completed' && (
                    <View style={{ marginTop: 8, padding: 12, backgroundColor: T.muted, borderRadius: 8 }}>
                      <Text style={{ fontSize: 12, color: T.mutedFg }}>{t('taskDetail.inReview')}</Text>
                    </View>
                  )}
                </View>
              </View>

              {/* DESCRIPTION */}
              {(task.description?.trim() ?? '').length > 0 && (
                <View style={{ marginTop: 18 }}>
                  <Text style={sectionHeader}>{t('createTask.details')}</Text>
                  <View style={{ backgroundColor: T.muted, borderRadius: 12, padding: 14 }}>
                    <Text style={labelStyle}>{t('taskDetail.description')}</Text>
                    <Text style={{ fontSize: 14, color: T.foreground, lineHeight: 20 }}>{task.description}</Text>
                  </View>
                </View>
              )}

              {/* CHECKLISTE */}
              <View style={{ marginTop: 18 }}>
                <Text style={sectionHeader}>{t('taskDetail.checklist')}</Text>
                {loadingExtra ? (
                  <ActivityIndicator size="small" style={{ paddingVertical: 12 }} />
                ) : checklist.length === 0 ? (
                  <Text style={{ fontSize: 14, color: T.mutedFg, fontStyle: 'italic' }}>{t('createTask.noChecklistItems')}</Text>
                ) : (
                  <View style={{ gap: 8 }}>
                    {checklist.map((item) => {
                      const canToggle = allowActions && isWorker && !!task.startedAt && (task.statusKey === 'in_progress' || task.statusKey === 'rejected');
                      return (
                        <Pressable
                          key={item.id}
                          onPress={canToggle ? async () => {
                            const newDone = !item.is_done;
                            const { error } = await supabase
                              .from('task_checklist_items')
                              .update({ is_done: newDone })
                              .eq('id', item.id);
                            if (!error) {
                              setChecklist((prev) => prev.map((i) => (i.id === item.id ? { ...i, is_done: newDone } : i)));
                            } else {
                              Alert.alert('', error.message || t('taskDetail.checklistUpdateError'));
                            }
                          } : undefined}
                          disabled={!canToggle}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: canToggle ? 1 : 0.7 }}
                        >
                          <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: item.is_done ? T.primary : T.border, backgroundColor: item.is_done ? T.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                            {item.is_done && <Feather name="check" size={14} color={T.primaryFg} />}
                          </View>
                          <Text style={{ flex: 1, fontSize: 14, color: T.foreground, textDecorationLine: item.is_done ? 'line-through' : undefined }}>{item.title}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </View>

              {/* ZEITERFASSUNG */}
              <View style={{ marginTop: 18 }}>
                <Text style={sectionHeader}>{t('taskDetail.timeTracked')}</Text>
                <Text style={{ fontSize: 15, color: T.foreground, fontWeight: '600' }}>{totalMinutes} min</Text>
              </View>

              {/* ANHÄNGE */}
              <View style={{ marginTop: 18 }}>
                {/* Mostrar adjuntos del admin siempre que existan (visible para todos: admin, manager, worker) */}
                {adminEvidences.length > 0 && (
                  <>
                    <View style={{ marginBottom: 10, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: T.primary + '18', borderRadius: 10, borderLeftWidth: 4, borderLeftColor: T.primary }}>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: T.primary, letterSpacing: 0.5 }}>{t('taskDetail.evidence')} (Admin)</Text>
                    </View>
                    <View style={{ gap: 8 }}>
                      {adminEvidences.map((ev) => {
                        const isImage = isImagePath(ev.file_path);
                        const imageUrl = evidenceSignedUrls[ev.id];
                        const imageFailed = evidenceImageFailed[ev.id];
                        const showImageThumb = isImage && imageUrl && !imageFailed;
                        if (isImage) {
                          return (
                            <Pressable key={ev.id} onPress={() => openEvidence(ev)} style={{ alignSelf: 'flex-start' }}>
                              {showImageThumb ? (
                                <Image
                                  source={{ uri: imageUrl }}
                                  style={{ width: 100, height: 100, borderRadius: 10, backgroundColor: T.muted }}
                                  resizeMode="cover"
                                  onError={() => setEvidenceImageFailed((prev) => ({ ...prev, [ev.id]: true }))}
                                />
                              ) : (
                                <View style={{ width: 100, height: 100, borderRadius: 10, backgroundColor: T.muted, alignItems: 'center', justifyContent: 'center' }}>
                                  <Feather name="image" size={32} color={T.mutedFg} />
                                  <Text style={{ fontSize: 11, color: T.mutedFg, marginTop: 4 }}>{t('taskDetail.viewImage')}</Text>
                                </View>
                              )}
                            </Pressable>
                          );
                        }
                        return (
                          <Pressable key={ev.id} onPress={() => openEvidence(ev)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: T.muted, borderRadius: 10 }}>
                            <Feather name="file" size={20} color={T.primary} />
                            <Text style={{ flex: 1, color: T.primary, fontWeight: '600' }} numberOfLines={1}>{ev.file_path.split('/').pop()}</Text>
                            <Feather name="external-link" size={16} color={T.mutedFg} />
                          </Pressable>
                        );
                      })}
                    </View>
                  </>
                )}

                {/* Mostrar adjuntos del worker cuando está completa/enviada */}
                {(task.statusKey === 'completed' || task.statusKey === 'approved' || task.statusKey === 'rejected') && task.startedAt && (
                  <>
                    <View style={{ marginTop: 18, marginBottom: 10, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: T.primary + '18', borderRadius: 10, borderLeftWidth: 4, borderLeftColor: T.primary }}>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: T.primary, letterSpacing: 0.5 }}>{t('taskDetail.evidence')} (Worker)</Text>
                    </View>
                    {workerEvidences.length === 0 ? (
                      <Text style={{ fontSize: 14, color: T.mutedFg }}>{t('taskDetail.noEvidence')}</Text>
                    ) : (
                      <View style={{ gap: 8 }}>
                        {workerEvidences.map((ev) => {
                          const isImage = isImagePath(ev.file_path);
                          const imageUrl = evidenceSignedUrls[ev.id];
                          const imageFailed = evidenceImageFailed[ev.id];
                          const showImageThumb = isImage && imageUrl && !imageFailed;
                          if (isImage) {
                            return (
                              <Pressable key={ev.id} onPress={() => openEvidence(ev)} style={{ alignSelf: 'flex-start' }}>
                                {showImageThumb ? (
                                  <Image
                                    source={{ uri: imageUrl }}
                                    style={{ width: 100, height: 100, borderRadius: 10, backgroundColor: T.muted }}
                                    resizeMode="cover"
                                    onError={() => setEvidenceImageFailed((prev) => ({ ...prev, [ev.id]: true }))}
                                  />
                                ) : (
                                  <View style={{ width: 100, height: 100, borderRadius: 10, backgroundColor: T.muted, alignItems: 'center', justifyContent: 'center' }}>
                                    <Feather name="image" size={32} color={T.mutedFg} />
                                    <Text style={{ fontSize: 11, color: T.mutedFg, marginTop: 4 }}>{t('taskDetail.viewImage')}</Text>
                                  </View>
                                )}
                              </Pressable>
                            );
                          }
                          return (
                            <Pressable key={ev.id} onPress={() => openEvidence(ev)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: T.muted, borderRadius: 10 }}>
                              <Feather name="file" size={20} color={T.primary} />
                              <Text style={{ flex: 1, color: T.primary, fontWeight: '600' }} numberOfLines={1}>{ev.file_path.split('/').pop()}</Text>
                              <Feather name="external-link" size={16} color={T.mutedFg} />
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </>
                )}

                {/* Worker: solo tras Completar → preguntar si desea subir evidencia; si Sí, mostrar botones */}
                {showEvidencePrompt && !userWantsToUploadEvidence && (
                  <View style={{ marginTop: 14 }}>
                    <Text style={{ fontSize: 15, color: T.foreground, fontWeight: '600', marginBottom: 12 }}>{t('taskDetail.evidenceQuestion')}</Text>
                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <Pressable onPress={() => { setUserWantsToUploadEvidence(true); }} style={{ flex: 1, paddingVertical: 12, alignItems: 'center', backgroundColor: T.primary, borderRadius: 12 }}>
                        <Text style={{ fontWeight: '700', color: T.primaryFg }}>{t('taskDetail.evidenceYes')}</Text>
                      </Pressable>
                      <Pressable onPress={() => { setShowEvidenceAfterComplete(false); setUserWantsToUploadEvidence(false); onClose(); }} style={{ flex: 1, paddingVertical: 12, alignItems: 'center', backgroundColor: T.muted, borderRadius: 12, borderWidth: 1, borderColor: T.border }}>
                        <Text style={{ fontWeight: '700', color: T.foreground }}>{t('taskDetail.evidenceNo')}</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
                {canUploadEvidence && (
                  <View style={{ marginTop: 10 }}>
                    <Text style={{ fontSize: 13, color: T.mutedFg, marginBottom: 8 }}>{t('taskDetail.evidenceOptional')}</Text>
                    <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                      <Pressable onPress={handleTakePhoto} style={{ flex: 1, minWidth: 120, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: T.border, borderRadius: 12 }}>
                        <Feather name="camera" size={20} color={T.primary} />
                        <Text style={{ fontWeight: '700', color: T.primary }}>{t('taskDetail.takePhoto')}</Text>
                      </Pressable>
                      <Pressable onPress={handlePickImageFromGallery} style={{ flex: 1, minWidth: 120, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: T.border, borderRadius: 12 }}>
                        <Feather name="image" size={20} color={T.primary} />
                        <Text style={{ fontWeight: '700', color: T.primary }}>{t('taskDetail.addEvidence')}</Text>
                      </Pressable>
                      <Pressable onPress={handleUploadFile} style={{ flex: 1, minWidth: 120, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: T.border, borderRadius: 12 }}>
                        <Feather name="upload" size={20} color={T.primary} />
                        <Text style={{ fontWeight: '700', color: T.primary }}>{t('taskDetail.addFile')}</Text>
                      </Pressable>
                    </View>
                    {showEvidencePrompt && userWantsToUploadEvidence && (
                      <Pressable onPress={() => { setShowEvidenceAfterComplete(false); setUserWantsToUploadEvidence(false); onClose(); }} style={{ marginTop: 12, paddingVertical: 12, alignItems: 'center', backgroundColor: T.muted, borderRadius: 12, borderWidth: 1, borderColor: T.border }}>
                        <Text style={{ fontWeight: '700', color: T.foreground }}>{t('taskDetail.doneWithEvidence')}</Text>
                      </Pressable>
                    )}
                  </View>
                )}
              </View>
            </ScrollView>

            {/* Actions */}
            <View style={{ gap: 10, marginTop: 20 }}>
              {/* Admin/Manager: Edit task (only before completed/approved, and only when actions are allowed) */}
              {canEdit && (
                <Pressable
                  onPress={() => {
                    if (task) onEdit?.(task);
                  }}
                  style={{ backgroundColor: T.card, borderRadius: 14, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: T.border }}
                >
                  <Text style={{ color: T.foreground, fontWeight: '800' }}>{t('taskDetail.edit')}</Text>
                </Pressable>
              )}
              {/* Worker: Take task */}
              {canTake && (
                <Pressable onPress={handleTakePress} style={{ backgroundColor: T.primary, borderRadius: 14, paddingVertical: 14, alignItems: 'center' }}>
                  <Text style={{ color: T.primaryFg, fontWeight: '800' }}>{t('task.action.take')}</Text>
                </Pressable>
              )}

              {/* Worker: Complete task */}
              {canCompleteTask && (
                <View style={{ gap: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: T.muted, borderRadius: 10, borderWidth: 1, borderColor: T.border }}>
                    <Text style={{ fontSize: 14, color: T.mutedFg, flex: 1 }}>{t('createTask.trackedMinutes')}</Text>
                    <TextInput
                      value={actualMinutesInput}
                      onChangeText={setActualMinutesInput}
                      placeholder="0"
                      placeholderTextColor={T.mutedFg}
                      keyboardType="number-pad"
                      style={{ width: 80, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: T.card, borderRadius: 6, borderWidth: 1, borderColor: T.border, fontSize: 14, color: T.foreground }}
                    />
                  </View>
                  {!workerAddingEvidenceBeforeComplete ? (
                    <Pressable onPress={handleCompletePress} style={{ backgroundColor: T.primary, borderRadius: 14, paddingVertical: 14, alignItems: 'center' }}>
                      <Text style={{ color: T.primaryFg, fontWeight: '800' }}>{t('task.action.complete')}</Text>
                    </Pressable>
                  ) : (
                    <View style={{ gap: 10 }}>
                      <Pressable onPress={handleCompleteAndSendPress} style={{ backgroundColor: T.primary, borderRadius: 14, paddingVertical: 14, alignItems: 'center' }}>
                        <Text style={{ color: T.primaryFg, fontWeight: '800' }}>{t('taskDetail.completeAndSend')}</Text>
                      </Pressable>
                      <Pressable onPress={() => setWorkerAddingEvidenceBeforeComplete(false)} style={{ backgroundColor: T.muted, borderRadius: 14, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: T.border }}>
                        <Text style={{ color: T.foreground, fontWeight: '800' }}>{t('taskDetail.cancel')}</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              )}

              {/* Worker: Retry rejected task */}
              {canRetry && (
                <Pressable onPress={handleRetryPress} style={{ backgroundColor: T.primary, borderRadius: 14, paddingVertical: 14, alignItems: 'center' }}>
                  <Text style={{ color: T.primaryFg, fontWeight: '800' }}>{t('taskDetail.retry')}</Text>
                </Pressable>
              )}

              {/* Admin/Manager: Approve/Reject */}
              {canApproveReject && (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Pressable onPress={handleApprovePress} style={{ flex: 1, backgroundColor: T.primary, borderRadius: 14, paddingVertical: 14, alignItems: 'center' }}>
                    <Text style={{ color: T.primaryFg, fontWeight: '800' }}>{t('task.action.approve')}</Text>
                  </Pressable>
                  <Pressable onPress={handleRejectPress} style={{ flex: 1, backgroundColor: T.card, borderRadius: 14, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: T.border }}>
                    <Text style={{ color: T.foreground, fontWeight: '800' }}>{t('task.action.reject')}</Text>
                  </Pressable>
                </View>
              )}

              {/* Admin/Manager: Crear siguiente ocurrencia (tareas recurrentes ya aprobadas) */}
              {canCreateNextOccurrence && (
                <Pressable
                  onPress={handleCreateNextOccurrence}
                  disabled={creatingNext}
                  style={{ backgroundColor: T.muted, borderRadius: 14, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: T.border }}
                >
                  {creatingNext ? (
                    <ActivityIndicator size="small" color={T.primary} />
                  ) : (
                    <Text style={{ color: T.foreground, fontWeight: '800' }}>{t('taskDetail.createNextOccurrence')}</Text>
                  )}
                </Pressable>
              )}

              {/* Close button when no actions (no mostrar si worker está en flujo "añadir evidencia opcional") */}
              {!canTake && !canCompleteTask && !canRetry && !canApproveReject && !canCreateNextOccurrence && !showEvidenceAfterComplete && (
                <Pressable onPress={onClose} style={{ backgroundColor: T.muted, borderRadius: 14, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: T.border }}>
                  <Text style={{ color: T.foreground, fontWeight: '800' }}>{t('task.action.close')}</Text>
                </Pressable>
              )}
            </View>

            {/* Reject Modal */}
            <Modal visible={rejectModalOpen} transparent animationType="fade">
              <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 24 }} onPress={() => setRejectModalOpen(false)}>
                <Pressable onPress={() => {}} style={{ backgroundColor: T.card, borderRadius: 16, padding: 20 }}>
                  <Text style={{ fontSize: 18, fontWeight: '700', color: T.foreground, marginBottom: 12 }}>{t('taskDetail.reviewReason')}</Text>
                  <TextInput
                    value={rejectReason}
                    onChangeText={setRejectReason}
                    placeholder={t('taskDetail.reviewReasonPlaceholder')}
                    placeholderTextColor={T.mutedFg}
                    multiline
                    numberOfLines={4}
                    style={{ backgroundColor: T.muted, borderWidth: 1, borderColor: T.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: T.foreground, minHeight: 100, textAlignVertical: 'top', marginBottom: 16 }}
                    autoFocus
                  />
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <Pressable onPress={() => setRejectModalOpen(false)} style={{ flex: 1, padding: 12, alignItems: 'center', backgroundColor: T.muted, borderRadius: 10 }}>
                      <Text style={{ color: T.foreground, fontWeight: '600' }}>{t('taskDetail.cancel')}</Text>
                    </Pressable>
                    <Pressable onPress={handleRejectConfirm} style={{ flex: 1, padding: 12, alignItems: 'center', backgroundColor: T.primary, borderRadius: 10 }}>
                      <Text style={{ color: T.primaryFg, fontWeight: '600' }}>{t('task.action.reject')}</Text>
                    </Pressable>
                  </View>
                </Pressable>
              </Pressable>
            </Modal>
          </View>
        </View>
      </Modal>
  );
}
