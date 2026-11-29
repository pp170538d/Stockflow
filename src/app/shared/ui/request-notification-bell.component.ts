import { DatePipe } from '@angular/common';
import { Component, ElementRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificationFilter, RequestNotification, RequestNotificationService } from '../../core/notifications/request-notification.service';

@Component({selector:'app-request-notification-bell',standalone:true,imports:[DatePipe,RouterLink],templateUrl:'./request-notification-bell.component.html'})
export class RequestNotificationBellComponent implements OnInit {
  readonly notifications=inject(RequestNotificationService);private host=inject(ElementRef<HTMLElement>);
  readonly open=signal(false);readonly filter=signal<NotificationFilter>('ALL');readonly menuId=signal<string|null>(null);
  readonly filtered=computed(()=>{const f=this.filter();const xs=this.notifications.items();return f==='UNREAD'?xs.filter(x=>!x.read_at):f==='FLAGGED'?xs.filter(x=>!!x.flagged_at):xs;});
  ngOnInit(){void this.notifications.connect();}
  toggle(){this.open.update(v=>!v);this.menuId.set(null);if(this.open())void this.notifications.load();}
  async openNotification(n:RequestNotification){this.open.set(false);this.menuId.set(null);await this.notifications.open(n);}
  toggleMenu(event:MouseEvent,id:string){event.stopPropagation();this.menuId.update(v=>v===id?null:id);}
  async toggleRead(event:MouseEvent,n:RequestNotification){event.stopPropagation();await this.notifications.setReadState(n,!n.read_at);this.menuId.set(null);}
  async toggleFlag(event:MouseEvent,n:RequestNotification){event.stopPropagation();await this.notifications.setFlag(n,!n.flagged_at);this.menuId.set(null);}
  @HostListener('document:click',['$event']) onDocumentClick(e:MouseEvent){if(!this.host.nativeElement.contains(e.target as Node)){this.open.set(false);this.menuId.set(null);}}
}
