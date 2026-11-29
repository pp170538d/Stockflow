import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { RealtimeChannel } from '@supabase/supabase-js';
import { AuthService } from '../auth/auth.service';
import { supabase } from '../supabase/supabase.client';

export type NotificationFilter = 'ALL' | 'UNREAD' | 'FLAGGED';
export interface RequestNotification {
  id:string; recipient_id:string; notification_type:string; title:string; message:string|null;
  request_id:string; request_number:string; request_title:string; read_at:string|null;
  flagged_at:string|null; created_at:string;
}

@Injectable({providedIn:'root'})
export class RequestNotificationService implements OnDestroy {
  private auth=inject(AuthService); private router=inject(Router); private channel:RealtimeChannel|null=null;
  private focusHandler=()=>void this.load();
  readonly items=signal<RequestNotification[]>([]); readonly unreadCount=signal(0); readonly flaggedCount=signal(0);
  readonly loading=signal(false); readonly error=signal<string|null>(null);

  async connect(){await this.load();const userId=this.auth.profile()?.id;if(!userId||this.channel)return;
    this.channel=supabase.channel(`request-notifications:${userId}`).on('postgres_changes',{event:'*',schema:'public',table:'request_notifications',filter:`recipient_id=eq.${userId}`},()=>void this.load()).subscribe();
    if(typeof window!=='undefined')window.addEventListener('focus',this.focusHandler);
  }
  async load(){if(!this.auth.profile()?.id)return;this.loading.set(true);this.error.set(null);
    const {data,error}=await supabase.rpc('list_request_notifications',{p_unread_only:false,p_limit:50,p_offset:0});this.loading.set(false);
    if(error){this.error.set(error.message);return;}const r=data as {items?:RequestNotification[];unread_count?:number;flagged_count?:number}|null;
    this.items.set(r?.items??[]);this.unreadCount.set(Number(r?.unread_count??0));this.flaggedCount.set(Number(r?.flagged_count??0));
  }
  async open(n:RequestNotification){if(!n.read_at)await this.setReadState(n,true);await this.router.navigate(['/request',n.request_id]);}
  async setReadState(n:RequestNotification,isRead:boolean){const {error}=await supabase.rpc('set_request_notification_read_state',{p_notification_id:n.id,p_is_read:isRead});if(error){this.error.set(error.message);return;}
    const now=new Date().toISOString();this.items.update(xs=>xs.map(x=>x.id===n.id?{...x,read_at:isRead?(x.read_at??now):null}:x));this.unreadCount.update(v=>Math.max(0,v+(isRead?-1:1)));
  }
  async setFlag(n:RequestNotification,flagged:boolean){const {error}=await supabase.rpc('set_request_notification_flag',{p_notification_id:n.id,p_flagged:flagged});if(error){this.error.set(error.message);return;}
    const now=new Date().toISOString();this.items.update(xs=>xs.map(x=>x.id===n.id?{...x,flagged_at:flagged?(x.flagged_at??now):null}:x));this.flaggedCount.update(v=>Math.max(0,v+(flagged?1:-1)));
  }
  async markAllRead(){const {error}=await supabase.rpc('mark_all_request_notifications_read');if(error){this.error.set(error.message);return;}const now=new Date().toISOString();this.items.update(xs=>xs.map(x=>({...x,read_at:x.read_at??now})));this.unreadCount.set(0);}
  ngOnDestroy(){if(this.channel)void supabase.removeChannel(this.channel);if(typeof window!=='undefined')window.removeEventListener('focus',this.focusHandler);}
}
