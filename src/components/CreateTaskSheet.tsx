import { supabase } from '@/src/lib/supabase';
import { T } from '@/src/theme/tokens';
import { Feather } from '@expo/vector-icons';
import { decode } from 'base64-arraybuffer';
import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TaskStatus, UiTask } from './TaskItem';

type Category = { id: string; name: string };
type Department = { id: string; name: string };
type AssigneeOption = { id: string; full_name: string };
type ChecklistItem = { id: string; text: string; completed: boolean };
type PendingPhoto = { uri: string };
type PendingFile = { uri: string; name?: string; mimeType?: string };

const RECURRENCE_OPTIONS = ['none', 'daily', 'weekly', 'monthly'] as const;

function toISODateOnly(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const sectionHeader = {
  fontSize: 11,
  fontWeight: '700' as const,
  color: T.primary,
  letterSpacing: 1,
  marginBottom: 14,
};
const labelStyle = { fontSize: 12, color: T.mutedFg, marginBottom: 6 };
const inputStyle = {
  backgroundColor: T.muted,
  borderWidth: 1,
  borderColor: T.border,
  borderRadius: 12,
  paddingHorizontal: 12,
  paddingVertical: 10,
  color: T.foreground,
};

export function CreateTaskSheet({
  visible,
  onClose,
  onCreated,
  mode = 'create',
  taskToEdit,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated: () => void;
  mode?: 'create' | 'edit';
  taskToEdit?: UiTask | null;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState(() => toISODateOnly(new Date()));
  const [recurrence, setRecurrence] = useState<typeof RECURRENCE_OPTIONS[number]>('none');
  const [departmentId, setDepartmentId] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [plannedHours, setPlannedHours] = useState('0');
  const [status, setStatus] = useState<TaskStatus>('pending');
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [newChecklistText, setNewChecklistText] = useState('');
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([]);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);

  const [categories, setCategories] = useState<Category[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [assignees, setAssignees] = useState<AssigneeOption[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [saving, setSaving] = useState(false);

  const [pickerOpen, setPickerOpen] = useState<'category' | 'assignee' | 'recurrence' | 'department' | null>(null);
  const [addModalOpen, setAddModalOpen] = useState<'category' | 'department' | null>(null);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    if (visible && mode === 'edit' && taskToEdit) {
      setTitle(taskToEdit.title);
      setDescription(taskToEdit.description ?? '');
      setPlannedHours(String(taskToEdit.plannedHours ?? 0));
      try {
        setDueDate(toISODateOnly(new Date(taskToEdit.dueDate)));
      } catch {
        setDueDate(toISODateOnly(new Date()));
      }
      const repeatValue = (taskToEdit.repeat as typeof RECURRENCE_OPTIONS[number] | null) ?? 'none';
      setRecurrence(repeatValue);
    }
  }, [visible, mode, taskToEdit?.id]);

  const loadOptions = useCallback(async () => {
    if (!visible) return;
    setLoadingOptions(true);

    const [catRes, deptRes, usersRes, meRes] = await Promise.all([
      supabase.from('categories').select('id, name').eq('is_active', true).order('name'),
      supabase.from('departments').select('id, name').eq('is_active', true).order('name'),
      supabase.functions.invoke('admin-list-users'),
      supabase.auth.getUser(),
    ]);

    const catData = (catRes.data ?? []) as Category[];
    setCategories(catData);
    if (mode === 'edit' && taskToEdit) {
      const match = catData.find((c) => c.name === (taskToEdit.category ?? ''));
      if (match) {
        setCategoryId(match.id);
      }
    } else if (catData.length > 0 && !categoryId) {
      setCategoryId(catData[0].id);
    }

    const deptData = (deptRes.data ?? []) as Department[];
    setDepartments(deptData);
    if (mode === 'edit' && taskToEdit) {
      const matchDept = deptData.find((d) => d.name === (taskToEdit.project ?? ''));
      if (matchDept) {
        setDepartmentId(matchDept.id);
      }
    }

    const usersPayload = usersRes.data as { ok?: boolean; users?: { id: string; full_name: string | null }[] } | null;
    const list: AssigneeOption[] = [];
    if (usersPayload?.ok && Array.isArray(usersPayload.users)) {
      usersPayload.users.forEach((u) => list.push({ id: u.id, full_name: u.full_name ?? '—' }));
    }
    const me = meRes.data?.user;
    if (me) {
      const exists = list.some((a) => a.id === me.id);
      if (!exists) list.unshift({ id: me.id, full_name: (me.user_metadata?.full_name as string) ?? me.email ?? '—' });
    }
    setAssignees(list);
    if (mode === 'edit' && taskToEdit) {
      const matchAssignee = list.find((a) => a.full_name === (taskToEdit.assigneeName ?? ''));
      if (matchAssignee) {
        setAssigneeId(matchAssignee.id);
      }
    } else if (list.length > 0 && !assigneeId) {
      setAssigneeId(list[0].id);
    }

    setLoadingOptions(false);
  }, [visible, mode, taskToEdit, categoryId, assigneeId]);

  useEffect(() => {
    if (visible) loadOptions();
  }, [visible, loadOptions]);

  const addCategory = async () => {
    const name = newName.trim();
    if (!name) return;
    const { data, error } = await supabase.from('categories').insert({ name, is_active: true }).select('id, name').single();
    if (error) {
      Alert.alert(t('createTask.error'), error.message);
      return;
    }
    setCategories((prev) => [...prev, data as Category].sort((a, b) => a.name.localeCompare(b.name)));
    setCategoryId((data as Category).id);
    setNewName('');
    setAddModalOpen(null);
    setPickerOpen(null);
  };

  const slugify = (s: string) => s.toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') || 'project';

  const addDepartment = async () => {
    const name = newName.trim();
    if (!name) return;
    const key = slugify(name);
    const { data, error } = await supabase.from('departments').insert({ name, key, is_active: true }).select('id, name').single();
    if (error) {
      Alert.alert(t('createTask.error'), error.message);
      return;
    }
    setDepartments((prev) => [...prev, data as Department].sort((a, b) => a.name.localeCompare(b.name)));
    setDepartmentId((data as Department).id);
    setNewName('');
    setAddModalOpen(null);
    setPickerOpen(null);
  };

  const pickPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('', t('createTask.photoPermission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'] as any,
      quality: 0.85,
      allowsMultipleSelection: true,
    });
    if (result.canceled) return;
    const newUris = result.assets.map((a) => ({ uri: a.uri }));
    setPendingPhotos((prev) => [...prev, ...newUris]);
  };

  const removePendingPhoto = (index: number) => {
    setPendingPhotos((prev) => prev.filter((_, i) => i !== index));
  };

  const pickFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const newFiles: PendingFile[] = res.assets.map((a) => ({
        uri: a.uri,
        name: a.name ?? undefined,
        mimeType: a.mimeType ?? undefined,
      }));
      setPendingFiles((prev) => [...prev, ...newFiles]);
    } catch (e) {
      console.log('document picker error', e);
    }
  };

  const removePendingFile = (index: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const addChecklistItem = () => {
    const text = newChecklistText.trim();
    if (!text) return;
    setChecklist((prev) => [...prev, { id: Date.now().toString(), text, completed: false }]);
    setNewChecklistText('');
  };

  const removeChecklistItem = (id: string) => {
    setChecklist((prev) => prev.filter((i) => i.id !== id));
  };

  const toggleChecklistItem = (id: string) => {
    setChecklist((prev) => prev.map((i) => (i.id === id ? { ...i, completed: !i.completed } : i)));
  };

  const handleSave = async () => {
    const titleTrim = title.trim();
    if (!titleTrim) {
      Alert.alert('', t('createTask.taskNamePlaceholder'));
      return;
    }
    const { data: { user: me } } = await supabase.auth.getUser();
    const userId = me?.id;
    if (!userId) {
      Alert.alert(t('createTask.error'), t('createTask.invalidSession'));
      return;
    }

    const hours = plannedHours.trim() ? parseFloat(plannedHours.replace(',', '.')) : 0;
    const planned_minutes = Math.round(Math.max(0, hours) * 60);
    const due_at = dueDate ? `${dueDate}T23:59:59.000Z` : new Date().toISOString();
    const repeatValue = recurrence === 'none' ? null : recurrence;

    setSaving(true);

    if (mode === 'edit' && taskToEdit) {
      const { error: updateError } = await supabase
        .from('tasks')
        .update({
          title: titleTrim,
          description: description.trim() || null,
          due_at,
          planned_minutes,
          category_id: categoryId || null,
          department_id: departmentId || null,
          assigned_to_user_id: assigneeId || null,
          ...(repeatValue && { repeat: repeatValue }),
        })
        .eq('id', taskToEdit.id);

      setSaving(false);
      if (updateError) {
        console.log('update task error', updateError);
        Alert.alert(t('createTask.error'), updateError.message ?? t('createTask.createFailed'));
        return;
      }
      Alert.alert('', t('createTask.created'));
      onCreated();
      return;
    }

    const { data: newTask, error: taskError } = await supabase
      .from('tasks')
      .insert({
        title: titleTrim,
        description: description.trim() || null,
        status,
        due_at,
        planned_minutes,
        category_id: categoryId || null,
        department_id: departmentId || null,
        assigned_to_user_id: assigneeId || null,
        created_by: userId,
        ...(repeatValue && { repeat: repeatValue }),
      })
      .select('id')
      .single();

    if (taskError || !newTask?.id) {
      setSaving(false);
      console.log('create task error', taskError);
      Alert.alert(t('createTask.error'), taskError?.message ?? t('createTask.createFailed'));
      return;
    }

    const taskId = newTask.id;

    for (let i = 0; i < checklist.length; i++) {
      const item = checklist[i];
      await supabase.from('task_checklist_items').insert({
        task_id: taskId,
        title: item.text,
        is_done: item.completed,
        sort_order: i,
        created_by: userId,
      });
    }


    for (const photo of pendingPhotos) {
      try {
        const ext = (photo.uri.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const filePath = `tasks/${taskId}/${Crypto.randomUUID()}.${ext}`;
        const base64 = await FileSystem.readAsStringAsync(photo.uri, { encoding: 'base64' });
        const arrayBuffer = decode(base64);
        const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
        const { error: uploadErr } = await supabase.storage
          .from('task-evidence')
          .upload(filePath, arrayBuffer, { contentType, upsert: false });
        if (uploadErr) {
          console.log('upload evidence error', uploadErr);
          continue;
        }
        const { error: rpcErr } = await supabase.rpc('add_task_evidence', {
          p_task_id: taskId,
          p_file_path: filePath,
          p_note: null,
        });
        if (rpcErr) {
          await supabase.from('task_evidence').insert({
            task_id: taskId,
            file_path: filePath,
            uploaded_by: userId,
            note: null,
          });
        }
      } catch (e) {
        console.log('evidence upload exception', e);
      }
    }

    for (const file of pendingFiles) {
      try {
        const ext = (file.name?.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
        const filePath = `tasks/${taskId}/${Crypto.randomUUID()}.${ext}`;
        const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: 'base64' });
        const arrayBuffer = decode(base64);
        const contentType = file.mimeType || 'application/octet-stream';
        const { error: uploadErr } = await supabase.storage
          .from('task-evidence')
          .upload(filePath, arrayBuffer, { contentType, upsert: false });
        if (uploadErr) {
          console.log('file evidence upload error', uploadErr);
          continue;
        }
        const { error: rpcErr } = await supabase.rpc('add_task_evidence', {
          p_task_id: taskId,
          p_file_path: filePath,
          p_note: null,
        });
        if (rpcErr) {
          await supabase.from('task_evidence').insert({
            task_id: taskId,
            file_path: filePath,
            uploaded_by: userId,
            note: null,
          });
        }
      } catch (e) {
        console.log('file evidence upload exception', e);
      }
    }

    setSaving(false);
    Alert.alert('', t('createTask.created'));
    onCreated();
  };

  const recurrenceLabel = (r: typeof RECURRENCE_OPTIONS[number]) => {
    const key: Record<typeof r, string> = { none: 'recurrenceNone', daily: 'recurrenceDaily', weekly: 'recurrenceWeekly', monthly: 'recurrenceMonthly' };
    return t(`createTask.${key[r]}`);
  };

  if (!visible) return null;

  const renderPicker = () => {
    if (pickerOpen === 'category') {
      return (
        <Modal visible transparent animationType="fade">
          <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }} onPress={() => setPickerOpen(null)}>
            <View style={{ backgroundColor: T.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, maxHeight: 320 }}>
              <ScrollView>
                {categories.map((c) => (
                  <Pressable key={c.id} onPress={() => { setCategoryId(c.id); setPickerOpen(null); }} style={{ paddingVertical: 12 }}>
                    <Text style={{ color: T.foreground, fontWeight: categoryId === c.id ? '700' : '400' }}>{c.name}</Text>
                  </Pressable>
                ))}
                <Pressable onPress={() => { setAddModalOpen('category'); setNewName(''); }} style={{ paddingVertical: 12, borderTopWidth: 1, borderTopColor: T.border, marginTop: 8 }}>
                  <Text style={{ color: T.primary, fontWeight: '600' }}>+ {t('createTask.categoryAdd')}</Text>
                </Pressable>
              </ScrollView>
            </View>
          </Pressable>
        </Modal>
      );
    }
    if (pickerOpen === 'assignee') {
      return (
        <Modal visible transparent animationType="fade">
          <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }} onPress={() => setPickerOpen(null)}>
            <View style={{ backgroundColor: T.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, maxHeight: 320 }}>
              <ScrollView>
                {assignees.map((a) => (
                  <Pressable key={a.id} onPress={() => { setAssigneeId(a.id); setPickerOpen(null); }} style={{ paddingVertical: 12 }}>
                    <Text style={{ color: T.foreground, fontWeight: assigneeId === a.id ? '700' : '400' }}>{a.full_name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </Pressable>
        </Modal>
      );
    }
    if (pickerOpen === 'recurrence') {
      return (
        <Modal visible transparent animationType="fade">
          <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }} onPress={() => setPickerOpen(null)}>
            <View style={{ backgroundColor: T.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16 }}>
              {RECURRENCE_OPTIONS.map((r) => (
                <Pressable key={r} onPress={() => { setRecurrence(r); setPickerOpen(null); }} style={{ paddingVertical: 12 }}>
                  <Text style={{ color: T.foreground, fontWeight: recurrence === r ? '700' : '400' }}>{recurrenceLabel(r)}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Modal>
      );
    }
    if (pickerOpen === 'department') {
      return (
        <Modal visible transparent animationType="fade">
          <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }} onPress={() => setPickerOpen(null)}>
            <View style={{ backgroundColor: T.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, maxHeight: 320 }}>
              <ScrollView>
                <Pressable onPress={() => { setDepartmentId(null); setPickerOpen(null); }} style={{ paddingVertical: 12 }}>
                  <Text style={{ color: T.mutedFg, fontWeight: !departmentId ? '700' : '400' }}>—</Text>
                </Pressable>
                {departments.map((d) => (
                  <Pressable key={d.id} onPress={() => { setDepartmentId(d.id); setPickerOpen(null); }} style={{ paddingVertical: 12 }}>
                    <Text style={{ color: T.foreground, fontWeight: departmentId === d.id ? '700' : '400' }}>{d.name}</Text>
                  </Pressable>
                ))}
                <Pressable onPress={() => { setAddModalOpen('department'); setNewName(''); }} style={{ paddingVertical: 12, borderTopWidth: 1, borderTopColor: T.border, marginTop: 8 }}>
                  <Text style={{ color: T.primary, fontWeight: '600' }}>+ {t('createTask.projectAdd')}</Text>
                </Pressable>
              </ScrollView>
            </View>
          </Pressable>
        </Modal>
      );
    }
    return null;
  };

  const addNameModal = () => {
    if (addModalOpen !== 'category' && addModalOpen !== 'department') return null;
    const isCategory = addModalOpen === 'category';
    return (
      <Modal visible transparent animationType="fade">
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: T.card, borderRadius: 16, padding: 20 }}>
            <Text style={labelStyle}>{isCategory ? t('createTask.newCategoryPlaceholder') : t('createTask.newProjectPlaceholder')}</Text>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder={isCategory ? t('createTask.newCategoryPlaceholder') : t('createTask.newProjectPlaceholder')}
              placeholderTextColor={T.mutedFg}
              style={inputStyle}
              autoFocus
            />
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 16 }}>
              <Pressable onPress={() => { setAddModalOpen(null); setNewName(''); }} style={{ flex: 1, padding: 12, alignItems: 'center', backgroundColor: T.muted, borderRadius: 10 }}>
                <Text style={{ color: T.foreground, fontWeight: '600' }}>{t('createTask.back')}</Text>
              </Pressable>
              <Pressable onPress={isCategory ? addCategory : addDepartment} style={{ flex: 1, padding: 12, alignItems: 'center', backgroundColor: T.primary, borderRadius: 10 }}>
                <Text style={{ color: T.primaryFg, fontWeight: '600' }}>{t('createTask.save')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: T.background, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, backgroundColor: T.card, borderBottomWidth: 1, borderBottomColor: T.border }}>
          <Pressable onPress={onClose} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} hitSlop={12}>
            <Feather name="arrow-left" size={22} color={T.mutedFg} />
            <Text style={{ color: T.mutedFg, fontWeight: '600' }}>{t('createTask.back')}</Text>
          </Pressable>
          <Pressable onPress={handleSave} disabled={saving} style={{ backgroundColor: saving ? T.muted : T.primary, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 }}>
            <Text style={{ color: T.primaryFg, fontWeight: '700' }}>{saving ? '…' : t('createTask.save')}</Text>
          </Pressable>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ maxWidth: 480, alignSelf: 'center', width: '100%', padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {/* GRUNDDATEN */}
          <View style={{ backgroundColor: T.card, borderRadius: 12, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: T.border, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}>
            <Text style={sectionHeader}>{t('createTask.grunddaten')}</Text>
            <View style={{ marginBottom: 14 }}>
              <Text style={labelStyle}>{t('createTask.taskName')}</Text>
              <TextInput placeholder={t('createTask.taskNamePlaceholder')} placeholderTextColor={T.mutedFg} value={title} onChangeText={setTitle} style={inputStyle} />
            </View>
            {loadingOptions ? (
              <ActivityIndicator size="small" style={{ marginVertical: 10 }} />
            ) : (
              <>
                <View style={{ marginBottom: 14 }}>
                  <Text style={labelStyle}>{t('createTask.category')}</Text>
                  <Pressable onPress={() => setPickerOpen('category')} style={{ ...inputStyle, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ color: categoryId ? T.foreground : T.mutedFg }}>{categories.find((c) => c.id === categoryId)?.name ?? '—'}</Text>
                    <Feather name="chevron-down" size={18} color={T.mutedFg} />
                  </Pressable>
                </View>
                <View style={{ marginBottom: 14 }}>
                  <Text style={labelStyle}>{t('createTask.assignee')}</Text>
                  <Pressable onPress={() => setPickerOpen('assignee')} style={{ ...inputStyle, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ color: assigneeId ? T.foreground : T.mutedFg }}>{assignees.find((a) => a.id === assigneeId)?.full_name ?? '—'}</Text>
                    <Feather name="chevron-down" size={18} color={T.mutedFg} />
                  </Pressable>
                </View>
                <View style={{ flexDirection: 'row', gap: 12, marginBottom: 14 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={labelStyle}>{t('createTask.dueDate')}</Text>
                    <TextInput value={dueDate} onChangeText={setDueDate} placeholder="YYYY-MM-DD" placeholderTextColor={T.mutedFg} style={inputStyle} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={labelStyle}>{t('createTask.recurrence')}</Text>
                    <Pressable onPress={() => setPickerOpen('recurrence')} style={{ ...inputStyle, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ color: T.foreground }}>{recurrenceLabel(recurrence)}</Text>
                      <Feather name="chevron-down" size={18} color={T.mutedFg} />
                    </Pressable>
                  </View>
                </View>
              </>
            )}
          </View>

          {/* DETAILS */}
          <View style={{ backgroundColor: T.card, borderRadius: 12, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: T.border, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}>
            <Text style={sectionHeader}>{t('createTask.details')}</Text>
            <View style={{ marginBottom: 14 }}>
              <Text style={labelStyle}>{t('createTask.project')}</Text>
              <Pressable onPress={() => setPickerOpen('department')} style={{ ...inputStyle, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: departmentId ? T.foreground : T.mutedFg }}>{departmentId ? departments.find((d) => d.id === departmentId)?.name : t('createTask.projectAdd')}</Text>
                <Feather name="chevron-down" size={18} color={T.mutedFg} />
              </Pressable>
            </View>
            <View style={{ marginBottom: 14 }}>
              <Text style={labelStyle}>{t('createTask.description')}</Text>
              <TextInput placeholder={t('createTask.descriptionPlaceholder')} placeholderTextColor={T.mutedFg} value={description} onChangeText={setDescription} multiline numberOfLines={4} style={{ ...inputStyle, minHeight: 100, textAlignVertical: 'top' }} />
            </View>
            <View style={{ marginBottom: 14 }}>
              <Text style={labelStyle}>{t('createTask.plannedHours')}</Text>
              <TextInput value={plannedHours} onChangeText={setPlannedHours} placeholder="0" placeholderTextColor={T.mutedFg} keyboardType="decimal-pad" style={inputStyle} />
            </View>
          </View>

          {/* CHECKLISTE */}
          <View style={{ backgroundColor: T.card, borderRadius: 12, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: T.border, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}>
            <Text style={{ ...sectionHeader, marginBottom: 14 }}>{t('createTask.checklist')}</Text>
            {checklist.length === 0 ? (
              <Text style={{ fontSize: 14, color: T.mutedFg, fontStyle: 'italic', marginBottom: 12 }}>{t('createTask.noChecklistItems')}</Text>
            ) : (
              <View style={{ gap: 10, marginBottom: 12 }}>
                {checklist.map((item) => (
                  <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Pressable onPress={() => toggleChecklistItem(item.id)} style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: T.border, backgroundColor: item.completed ? T.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {item.completed && <Feather name="check" size={14} color={T.primaryFg} />}
                    </Pressable>
                    <Text style={{ flex: 1, fontSize: 14, color: T.foreground, textDecorationLine: item.completed ? 'line-through' : undefined }}>{item.text}</Text>
                    <Pressable onPress={() => removeChecklistItem(item.id)} hitSlop={8}>
                      <Feather name="x" size={18} color={T.mutedFg} />
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput placeholder={t('createTask.addChecklistItem')} placeholderTextColor={T.mutedFg} value={newChecklistText} onChangeText={setNewChecklistText} onSubmitEditing={addChecklistItem} returnKeyType="done" style={{ ...inputStyle, flex: 1 }} />
              <Pressable onPress={addChecklistItem} style={{ backgroundColor: T.primary, paddingHorizontal: 14, borderRadius: 10, justifyContent: 'center' }}>
                <Text style={{ color: T.primaryFg, fontWeight: '600' }}>+</Text>
              </Pressable>
            </View>
          </View>

          {/* ANHÄNGE */}
          <View style={{ backgroundColor: T.card, borderRadius: 12, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: T.border, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}>
            <Text style={sectionHeader}>{t('createTask.attachments')}</Text>
            <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
              <Pressable onPress={pickPhoto} style={{ width: '48%', borderWidth: 2, borderStyle: 'dashed', borderColor: T.border, borderRadius: 12, paddingVertical: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: T.muted }}>
                <Feather name="camera" size={28} color={T.mutedFg} />
                <Text style={{ marginTop: 8, fontSize: 14, color: T.mutedFg }}>{t('createTask.photo')}</Text>
              </Pressable>
              <Pressable onPress={pickFile} style={{ width: '48%', borderWidth: 2, borderStyle: 'dashed', borderColor: T.border, borderRadius: 12, paddingVertical: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: T.muted }}>
                <Feather name="upload" size={28} color={T.mutedFg} />
                <Text style={{ marginTop: 8, fontSize: 14, color: T.mutedFg }}>{t('createTask.file')}</Text>
              </Pressable>
            </View>
            {pendingPhotos.length > 0 && (
              <View style={{ marginTop: 12 }}>
                <Text style={{ ...labelStyle, marginBottom: 8 }}>{pendingPhotos.length} foto(s)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -4 }}>
                  {pendingPhotos.map((p, i) => (
                    <View key={i} style={{ width: 72, height: 72, marginHorizontal: 4, borderRadius: 8, overflow: 'hidden', backgroundColor: T.muted }}>
                      <Image source={{ uri: p.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                      <Pressable onPress={() => removePendingPhoto(i)} style={{ position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}>
                        <Feather name="x" size={14} color="#fff" />
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}
            {pendingFiles.length > 0 && (
              <View style={{ marginTop: 12 }}>
                <Text style={{ ...labelStyle, marginBottom: 8 }}>{pendingFiles.length} archivo(s)</Text>
                <View style={{ gap: 8 }}>
                  {pendingFiles.map((f, i) => (
                    <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: T.muted, borderRadius: 10 }}>
                      <Feather name="file" size={20} color={T.primary} />
                      <Text style={{ flex: 1, fontSize: 14, color: T.foreground }} numberOfLines={1}>{f.name ?? 'Archivo'}</Text>
                      <Pressable onPress={() => removePendingFile(i)} hitSlop={8}>
                        <Feather name="x" size={18} color={T.mutedFg} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </View>

        </ScrollView>
      </View>

      {renderPicker()}
      {addNameModal()}
    </Modal>
  );
}
