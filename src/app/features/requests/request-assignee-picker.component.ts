import { Component, ElementRef, HostListener, computed, input, output, signal } from '@angular/core';
import { RequestRecipient } from './request.service';

@Component({
  selector: 'app-request-assignee-picker',
  standalone: true,
  template: `
    <div class="relative">
      <button type="button" (click)="toggle()" [disabled]="disabled()"
        class="flex h-11 w-full items-center gap-3 rounded-xl border border-slate-300 bg-white px-3 text-left text-sm outline-none transition hover:border-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:bg-slate-50">
        <span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>
          </svg>
        </span>
        <span class="min-w-0 flex-1">
          @if (selectedPerson(); as person) {
            <span class="block truncate font-semibold text-slate-900">{{ person.display_name }}</span>
            <span class="block text-[10px] font-semibold tracking-wide text-brand-600">{{ person.role }}</span>
          } @else {
            <span class="text-slate-400">Choose assignee</span>
          }
        </span>
        <svg class="h-4 w-4 text-slate-400 transition-transform" [class.rotate-180]="open()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>
      </button>

      @if (open()) {
        <div class="absolute z-50 mt-2 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div class="border-b border-slate-100 p-2">
            <div class="relative">
              <svg class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              <input type="search" autofocus [value]="search()" (input)="search.set($any($event.target).value)"
                (keydown.escape)="close()" placeholder="Search name, email or role…"
                class="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20" />
            </div>
          </div>
          <div class="max-h-64 overflow-y-auto p-2">
            @for (person of filteredPeople(); track person.id) {
              <button type="button" (click)="choose(person.id)"
                class="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-slate-50"
                [class.bg-brand-50]="person.id === selectedId()">
                <span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-600">
                  {{ initials(person.display_name) }}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-semibold text-slate-900">{{ person.display_name }}</span>
                  <span class="block truncate text-xs text-slate-500">{{ person.email }}</span>
                  <span class="mt-0.5 block text-[10px] font-semibold tracking-wide text-brand-600">{{ person.role }}</span>
                </span>
                @if (person.id === selectedId()) {
                  <svg class="h-4 w-4 shrink-0 text-brand-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m5 12 4 4L19 6"/></svg>
                }
              </button>
            } @empty {
              <div class="px-3 py-8 text-center text-sm text-slate-500">No people match this search.</div>
            }
          </div>
          <div class="border-t border-slate-100 bg-slate-50 px-3 py-2 text-[11px] text-slate-400">
            {{ filteredPeople().length }} of {{ people().length }} people
          </div>
        </div>
      }
    </div>
  `,
})
export class RequestAssigneePickerComponent {
  readonly people = input.required<RequestRecipient[]>();
  readonly selectedId = input('');
  readonly disabled = input(false);
  readonly selected = output<string>();

  readonly open = signal(false);
  readonly search = signal('');
  readonly selectedPerson = computed(() => this.people().find((person) => person.id === this.selectedId()) ?? null);
  readonly filteredPeople = computed(() => {
    const query = this.search().trim().toLowerCase();
    if (!query) return this.people();
    return this.people().filter((person) =>
      person.display_name.toLowerCase().includes(query) ||
      person.email.toLowerCase().includes(query) ||
      person.role.toLowerCase().includes(query)
    );
  });

  constructor(private readonly host: ElementRef<HTMLElement>) {}

  toggle(): void {
    if (this.disabled()) return;
    this.open.update((value) => !value);
    if (!this.open()) this.search.set('');
  }

  choose(id: string): void {
    this.selected.emit(id);
    this.close();
  }

  close(): void {
    this.open.set(false);
    this.search.set('');
  }

  initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?';
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.host.nativeElement.contains(event.target as Node)) this.close();
  }
}
