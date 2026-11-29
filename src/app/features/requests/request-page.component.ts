import { DatePipe } from '@angular/common';
import { Component, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../shared/ui/toast.service';
import { RequestActivityItem, RequestAttachment, RequestDetailResponse, RequestService, RequestStatus } from './request.service';
import { ConfirmService } from '../../shared/ui/confirm.service';

type Mode = 'COMMENT' | 'CLARIFICATION_REQUEST' | 'CLARIFICATION_RESPONSE' | 'RESOLVE' | null; type Tone = 'success' | 'warning' | 'error' | 'info' | 'neutral';
@Component({ selector: 'app-request-page', standalone: true, imports: [DatePipe, RouterLink], templateUrl: './request-page.component.html' })
export class RequestPageComponent implements OnInit {
    private route = inject(ActivatedRoute);
    private readonly confirm = inject(ConfirmService);
    readonly auth = inject(AuthService); private svc = inject(RequestService); private toast = inject(ToastService);
    readonly id = this.route.snapshot.paramMap.get('id')!; readonly detail = signal<RequestDetailResponse | null>(null); readonly attachments = signal<RequestAttachment[]>([]); readonly remaining = signal(0); readonly loading = signal(true); readonly saving = signal(false); readonly error = signal<string | null>(null); readonly mode = signal<Mode>(null); readonly text = signal(''); readonly uploading = signal(false);
    readonly item = computed(() => this.detail()?.item ?? null); readonly isCreator = computed(() => this.item()?.created_by === this.auth.profile()?.id); readonly closed = computed(() => ['RESOLVED', 'CANCELLED'].includes(this.item()?.status ?? '')); readonly canAct = computed(() => !this.isCreator() && !this.closed()); readonly waiting = computed(() => this.item()?.status === 'WAITING');
    ngOnInit() { void this.load(); } statusLabel(s: RequestStatus) { return { OPEN: 'Open', IN_PROGRESS: 'In progress', WAITING: 'Waiting', RESOLVED: 'Resolved', CANCELLED: 'Cancelled' }[s]; } statusTone(s: RequestStatus): Tone { return { OPEN: 'info', IN_PROGRESS: 'warning', WAITING: 'warning', RESOLVED: 'success', CANCELLED: 'neutral' }[s] as Tone; } owner() { const i = this.item(); return i?.assigned_to_name ?? ({ MANAGER_QUEUE: 'Manager queue', ADMIN_QUEUE: 'Admin queue', MANAGER_AND_ADMIN: 'Manager + admin queues', DIRECT: 'Assigned' }[i?.routing_mode ?? 'DIRECT']); } eventLabel(e: RequestActivityItem) { return ({ CREATED: 'Request created', STARTED: 'Work started', CLARIFICATION_REQUESTED: 'Clarification requested', CLARIFICATION_PROVIDED: 'Clarification provided', RESOLVED: 'Request resolved', ATTACHMENT_ADDED: 'Attachment added' } as Record<string, string>)[e.event_type ?? ''] ?? e.event_type ?? 'Updated'; }
    open(
        mode: Exclude<Mode, null>
    ): void {
        this.mode.set(mode);
        this.text.set('');
        this.error.set(null);

        requestAnimationFrame(() => {
            this.actionPanel?.nativeElement.scrollIntoView({
                behavior: 'smooth',
                block: 'center',
            });

            setTimeout(() => {
                this.actionTextarea?.nativeElement.focus();
            }, 350);
        });
    }
    actionPlaceholder(): string {
        switch (this.mode()) {
            case 'COMMENT':
                return 'Write a comment…';

            case 'CLARIFICATION_REQUEST':
                return 'What information do you need?';

            case 'CLARIFICATION_RESPONSE':
                return 'Provide the requested information…';

            case 'RESOLVE':
                return 'Describe what was done and how the request was resolved…';

            default:
                return 'Add details…';
        }
    }
    readonly deletingAttachmentId =
        signal<string | null>(null);

    async removeAttachment(
        attachment: RequestAttachment
    ): Promise<void> {
        if (
            this.item()?.status !== 'OPEN' ||
            this.deletingAttachmentId()
        ) {
            return;
        }

        const confirmed = await this.confirm.ask({
            title: 'Remove attachment?',
            message:
                `"${attachment.file_name}" will be permanently deleted. ` +
                'This can only be done while the request is open. ' +
                'The removal will remain recorded in activity.',
            confirmLabel: 'Remove attachment',
            cancelLabel: 'Keep attachment',
            tone: 'danger',
        });

        if (!confirmed) {
            return;
        }

        this.deletingAttachmentId.set(attachment.id);

        try {
            const error = await this.svc.removeAttachment(
                attachment.id
            );

            if (error) {
                this.toast.error(error);
                return;
            }

            this.toast.success('Attachment removed.');

            await this.load();
        } finally {
            this.deletingAttachmentId.set(null);
        }
    }

    cancel() { this.mode.set(null); this.text.set(''); }
    async start() { await this.run(() => this.svc.start(this.id), 'Request started.'); } async submit() { const t = this.text().trim(); if (!t) { this.error.set('Add a message.'); return; } const m = this.mode(); if (!m) return; const fn = m === 'COMMENT' ? () => this.svc.addComment(this.id, t) : m === 'CLARIFICATION_REQUEST' ? () => this.svc.requestClarification(this.id, t) : m === 'CLARIFICATION_RESPONSE' ? () => this.svc.provideClarification(this.id, t) : () => this.svc.resolve(this.id, t); await this.run(fn, m === 'RESOLVE' ? 'Request resolved.' : 'Saved.'); }
    @ViewChild('actionPanel')
    private actionPanel?: ElementRef<HTMLElement>;

    @ViewChild('actionTextarea')
    private actionTextarea?: ElementRef<HTMLTextAreaElement>;
    async filesSelected(
        files: FileList | null
    ): Promise<void> {
        if (!files?.length) return;

        const allowed = Array.from(files)
            .slice(0, this.remaining());

        this.uploading.set(true);

        try {
            for (const file of allowed) {
                const error =
                    await this.svc.uploadAttachment(
                        this.id,
                        file
                    );

                if (error) {
                    this.toast.error(error);
                    break;
                }
            }

            await this.load();
        } finally {
            this.uploading.set(false);
        }
    }

    activityLabel(
        activity: RequestActivityItem
    ): string {
        const actor =
            activity.actor_name?.trim() ||
            'System';

        const fileName =
            activity.event_data?.['file_name'];

        const safeFileName =
            typeof fileName === 'string' &&
                fileName.trim()
                ? fileName
                : null;

        switch (activity.event_type) {
            case 'CREATED':
                return `${actor} created the request`;

            case 'ASSIGNED':
                return `${actor} assigned the request`;

            case 'STARTED':
                return `${actor} started working`;

            case 'COMMENT_ADDED':
                return `${actor} added a comment`;

            case 'ATTACHMENT_ADDED':
                return safeFileName
                    ? `${actor} added ${safeFileName}`
                    : `${actor} added an attachment`;

            case 'ATTACHMENT_REMOVED':
                return safeFileName
                    ? `${actor} removed ${safeFileName}`
                    : `${actor} removed an attachment`;

            case 'CLARIFICATION_REQUESTED':
                return `${actor} requested clarification`;

            case 'CLARIFICATION_PROVIDED':
                return `${actor} provided clarification`;

            case 'RESOLVED':
                return `${actor} resolved the request`;

            case 'REOPENED':
                return `${actor} reopened the request`;

            case 'CANCELLED':
                return `${actor} cancelled the request`;

            case 'RELATED_OPERATION_COMPLETED':
                return `${actor} completed the related operation`;

            default:
                return this.eventLabel(activity);
        }
    }

    openAttachment(a: RequestAttachment) { if (a.url) window.open(a.url, '_blank', 'noopener'); } formatSize(n: number) { return n < 1048576 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`; }
    private async run(fn: () => Promise<string | null>, ok: string) { this.saving.set(true); const e = await fn(); this.saving.set(false); if (e) { this.error.set(e); this.toast.error(e); return; } this.toast.success(ok); this.cancel(); await this.load(); }
    private async load() { this.loading.set(true); const r = await this.svc.getDetail(this.id); this.loading.set(false); if (r.error) { this.error.set(r.error); return; } this.detail.set(r.data); await this.loadAttachments(); } private async loadAttachments() { const r = await this.svc.listAttachments(this.id); if (r.error) { this.error.set(r.error); return; } this.attachments.set(r.items); this.remaining.set(r.remaining); }
}
