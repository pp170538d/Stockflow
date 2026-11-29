import { Injectable, signal } from '@angular/core';
import { supabase } from '../../core/supabase/supabase.client';

export type RequestScope = 'INBOX' | 'SENT' | 'LOCATIONS' | 'ALL';
export type RequestStatus = 'OPEN' | 'IN_PROGRESS' | 'WAITING' | 'RESOLVED' | 'CANCELLED';
export type RequestPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';
export type RequestRoutingMode = 'DIRECT' | 'MANAGER_QUEUE' | 'ADMIN_QUEUE' | 'MANAGER_AND_ADMIN';

export interface RequestListRow {
  id: string;
  request_number: string;
  request_type: string;
  title: string;
  description: string | null;
  status: RequestStatus;
  attention_state: 'NONE' | 'CLARIFICATION_NEEDED' | 'REVIEW_NEEDED';
  priority: RequestPriority;
  routing_mode: RequestRoutingMode;
  object_id: string;
  object_name: string;
  created_by: string;
  created_by_name: string;
  assigned_to: string | null;
  assigned_to_name: string | null;
  due_at: string | null;
  started_at: string | null;
  resolved_at: string | null;
  comment_count: number;
  is_overdue: boolean;
  created_at: string;
  updated_at: string;
}

export interface RequestRecipient {
  id: string;
  full_name: string | null;
  email: string;
  role: 'ADMIN' | 'MANAGER' | 'SELLER';
  object_id: string | null;
  display_name: string;
}

export interface RequestLocation { id: string; name: string; }

export interface CreateRequestInput {
  requestType: string;
  title: string;
  description: string | null;
  routingMode: RequestRoutingMode;
  objectId: string | null;
  assignedTo: string | null;
  priority: RequestPriority;
  dueAt: string | null;
}

interface RequestListResponse {
  items: RequestListRow[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
  scope: RequestScope;
}

@Injectable({ providedIn: 'root' })
export class RequestService {
  readonly items = signal<RequestListRow[]>([]);
  readonly total = signal(0);
  readonly hasMore = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  async loadLocations(): Promise<{ items: RequestLocation[]; error: string | null }> {
    const { data, error } = await supabase.from('objects').select('id, name').eq('active', true).order('name');
    return { items: error ? [] : ((data ?? []) as RequestLocation[]), error: error?.message ?? null };
  }

  async loadRecipients(objectId: string): Promise<{ items: RequestRecipient[]; error: string | null }> {
    const { data, error } = await supabase.rpc('list_request_recipients', { p_object_id: objectId });
    const result = data as { items?: RequestRecipient[] } | null;
    return { items: error ? [] : (result?.items ?? []), error: error?.message ?? null };
  }

  async create(input: CreateRequestInput): Promise<{ requestNumber: string | null; error: string | null }> {
    const { data, error } = await supabase.rpc('create_request', {
      p_request_type: input.requestType,
      p_title: input.title,
      p_description: input.description,
      p_routing_mode: input.routingMode,
      p_object_id: input.objectId,
      p_assigned_to: input.assignedTo,
      p_priority: input.priority,
      p_due_at: input.dueAt,
      p_related_entity_type: null,
      p_related_entity_id: null,
    });
    const result = data as { request_number?: string } | null;
    return { requestNumber: error ? null : (result?.request_number ?? null), error: error?.message ?? null };
  }

  async getDetail(requestId: string): Promise<{ data: RequestDetailResponse | null; error: string | null }> {
    const { data, error } = await supabase.rpc('get_request_detail', { p_request_id: requestId });
    return { data: error ? null : (data as unknown as RequestDetailResponse), error: error?.message ?? null };
  }
  async addComment(requestId: string, message: string): Promise<string | null> { const { error } = await supabase.rpc('add_request_comment', { p_request_id: requestId, p_message: message }); return error?.message ?? null; }
  async start(requestId: string): Promise<string | null> { const { error } = await supabase.rpc('start_request', { p_request_id: requestId }); return error?.message ?? null; }
  async resolve(requestId: string, summary: string): Promise<string | null> { const { error } = await supabase.rpc('resolve_request', { p_request_id: requestId, p_resolution_summary: summary }); return error?.message ?? null; }
  async requestClarification(requestId: string, question: string): Promise<string | null> { const { error } = await supabase.rpc('request_clarification', { p_request_id: requestId, p_question: question }); return error?.message ?? null; }
  async provideClarification(requestId: string, answer: string): Promise<string | null> { const { error } = await supabase.rpc('provide_clarification', { p_request_id: requestId, p_answer: answer }); return error?.message ?? null; }

  async listAttachments(requestId: string): Promise<{ items: RequestAttachment[]; remaining: number; error: string | null }> {
    const { data, error } = await supabase.rpc('list_request_attachments', { p_request_id: requestId });
    if (error) return { items: [], remaining: 0, error: error.message };
    const result = data as { items?: RequestAttachment[]; remaining_slots?: number } | null;
    const items = result?.items ?? [];
    await Promise.all(items.map(async item => { const signed = await supabase.storage.from('request-attachments').createSignedUrl(item.storage_path, 600); item.url = signed.data?.signedUrl; }));
    return { items, remaining: Number(result?.remaining_slots ?? 0), error: null };
  }
  async uploadAttachment(requestId: string, file: File): Promise<string | null> {
    const prep = await supabase.rpc('prepare_request_attachment', { p_request_id: requestId, p_file_name: file.name, p_content_type: file.type, p_file_size: file.size });
    if (prep.error) return prep.error.message;
    const row = prep.data as { id: string; storage_path: string };
    const upload = await supabase.storage.from('request-attachments').upload(row.storage_path, file, { contentType: file.type, upsert: false });
    if (upload.error) { await supabase.rpc('cancel_request_attachment_upload', { p_attachment_id: row.id }); return upload.error.message; }
    const confirmed = await supabase.rpc(
      'confirm_request_attachment',
      {
        p_attachment_id: row.id,
      }
    );

    if (confirmed.error) {
      return confirmed.error.message;
    }
    return null;
  }

  async removeAttachment(
  attachmentId: string
): Promise<string | null> {
  const { error } =
    await supabase.functions.invoke(
      'remove-request-attachment',
      {
        body: {
          attachmentId,
        },
      }
    );

  return error?.message ?? null;
}

  async load(
    scope: RequestScope,
    limit: number,
    offset: number,
    filters: {
      search?: string;
      priority?: string;
      status?: string;
      requestType?: string;
      objectId?: string;
    } = {}
  ): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    const { data, error } = await supabase.rpc('list_requests', {
      p_scope: scope,
      p_search: filters.search?.trim() || null,
      p_priority: filters.priority || null,
      p_status: filters.status || null,
      p_request_type: filters.requestType || null,
      p_object_id: filters.objectId || null,
      p_limit: limit,
      p_offset: offset,
    });
    if (error) {
      this.items.set([]); this.total.set(0); this.hasMore.set(false);
      this.error.set(error.message); this.loading.set(false); return;
    }
    const result = data as unknown as RequestListResponse | null;
    this.items.set(result?.items ?? []);
    this.total.set(Number(result?.total ?? 0));
    this.hasMore.set(Boolean(result?.has_more));
    this.loading.set(false);
  }
}

export interface RequestActivityItem {
  id: string;
  type: 'COMMENT' | 'EVENT';
  author_id?: string;
  author_name?: string;
  message?: string;
  event_type?: string;
  actor_id?: string | null;
  actor_name?: string;
  event_data?: Record<string, unknown>;
  created_at: string;
}

export interface RequestDetailResponse {
  item: RequestListRow & {
    resolution_summary: string | null;
    cancelled_at: string | null;
    cancellation_reason: string | null;
  };
  activity: RequestActivityItem[];
}

export interface RequestAttachment { id: string; request_id: string; uploaded_by: string; uploaded_by_name: string; storage_path: string; file_name: string; content_type: string; file_size: number; created_at: string; url?: string; }
