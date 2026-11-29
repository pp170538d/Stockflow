import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { EmptyStateComponent } from '../../shared/ui/empty-state.component';
import { CreateRequestDrawerComponent } from './create-request-drawer.component';
import { RequestListRow, RequestPriority, RequestScope, RequestStatus, RequestService } from './request.service';

type BadgeTone = 'success'|'warning'|'error'|'info'|'neutral';
interface ScopeTab { scope: RequestScope; label: string; }

@Component({selector:'app-request',standalone:true,imports:[DatePipe,EmptyStateComponent,CreateRequestDrawerComponent],templateUrl:'./request.component.html'})
export class RequestComponent implements OnInit {
  readonly auth=inject(AuthService); readonly svc=inject(RequestService); private router=inject(Router);
  readonly pageSize=20; readonly scope=signal<RequestScope>('INBOX'); readonly offset=signal(0); readonly createOpen=signal(false);
  readonly search=signal(''); readonly priorityFilter=signal(''); readonly statusFilter=signal(''); readonly typeFilter=signal('');
  readonly hasFilters=computed(()=>Boolean(this.search().trim()||this.priorityFilter()||this.statusFilter()||this.typeFilter()));
  private searchTimer: ReturnType<typeof setTimeout>|null=null;
  readonly tabs=computed<ScopeTab[]>(()=>{
    const base:ScopeTab[]=[{scope:'INBOX',label:'Inbox'},{scope:'SENT',label:'Sent'}];
    if(this.auth.profile()?.role==='MANAGER') base.push({scope:'LOCATIONS',label:'Locations'});
    if(this.auth.profile()?.role==='ADMIN') base.push({scope:'ALL',label:'All'});
    return base;
  });
  readonly page=computed(()=>Math.floor(this.offset()/this.pageSize)+1);
  readonly pageCount=computed(()=>Math.max(1,Math.ceil(this.svc.total()/this.pageSize)));
  readonly emptyTitle=computed(()=>({INBOX:'Your inbox is clear',SENT:'No requests sent',LOCATIONS:'No requests for your locations',ALL:'No requests yet'}[this.scope()]));
  readonly emptySubtitle=computed(()=>({INBOX:'Requests that need your action will appear here.',SENT:'Requests you create will appear here.',LOCATIONS:'Requests linked to your assigned locations will appear here.',ALL:'All company requests will appear here.'}[this.scope()]));
  ngOnInit():void{void this.reload();}
  async selectScope(scope:RequestScope){if(this.scope()===scope)return;this.scope.set(scope);this.offset.set(0);await this.reload();}
  async previousPage(){if(!this.offset())return;this.offset.update(v=>Math.max(0,v-this.pageSize));await this.reload();}
  async nextPage(){if(!this.svc.hasMore())return;this.offset.update(v=>v+this.pageSize);await this.reload();}
  openDetail(id:string){void this.router.navigate(['/request',id]);}
  async onCreated(){this.createOpen.set(false);this.scope.set('SENT');this.offset.set(0);await this.reload();}
  onSearch(value:string){this.search.set(value);this.offset.set(0);if(this.searchTimer)clearTimeout(this.searchTimer);this.searchTimer=setTimeout(()=>void this.reload(),300);}
  async applyFilters(){this.offset.set(0);await this.reload();}
  async clearFilters(){this.search.set('');this.priorityFilter.set('');this.statusFilter.set('');this.typeFilter.set('');this.offset.set(0);await this.reload();}
  async retry(){await this.reload();}
  statusLabel(s:RequestStatus){return {OPEN:'Open',IN_PROGRESS:'In progress',WAITING:'Waiting',RESOLVED:'Resolved',CANCELLED:'Cancelled'}[s];}
  statusTone(s:RequestStatus):BadgeTone{return {OPEN:'info',IN_PROGRESS:'warning',WAITING:'warning',RESOLVED:'success',CANCELLED:'neutral'}[s] as BadgeTone;}
  priorityTone(p:RequestPriority):BadgeTone{return {LOW:'neutral',NORMAL:'info',HIGH:'warning',CRITICAL:'error'}[p] as BadgeTone;}
  ownerLabel(item:RequestListRow){if(item.assigned_to_name)return item.assigned_to_name;return {MANAGER_QUEUE:'Manager queue',ADMIN_QUEUE:'Admin queue',MANAGER_AND_ADMIN:'Manager + admin queues',DIRECT:'Assigned'}[item.routing_mode];}
  private async reload(){await this.svc.load(this.scope(),this.pageSize,this.offset(),{search:this.search(),priority:this.priorityFilter(),status:this.statusFilter(),requestType:this.typeFilter()});}
}
