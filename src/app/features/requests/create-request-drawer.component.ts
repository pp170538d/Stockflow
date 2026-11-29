import { Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { DrawerComponent } from '../../shared/ui/drawer.component';
import { LocationPickerComponent } from '../../shared/ui/location-picker.component';
import { ToastService } from '../../shared/ui/toast.service';
import { RequestAssigneePickerComponent } from './request-assignee-picker.component';
import { RequestLocation, RequestPriority, RequestRecipient, RequestRoutingMode, RequestService } from './request.service';

@Component({selector:'app-create-request-drawer',standalone:true,imports:[DrawerComponent,LocationPickerComponent,RequestAssigneePickerComponent],templateUrl:'./create-request-drawer.component.html'})
export class CreateRequestDrawerComponent implements OnInit {
 private auth=inject(AuthService);private svc=inject(RequestService);private toast=inject(ToastService);
 readonly closed=output<void>();readonly created=output<void>();
 readonly role=computed(()=>this.auth.profile()?.role??'SELLER');
 readonly locations=signal<RequestLocation[]>([]);readonly recipients=signal<RequestRecipient[]>([]);
 readonly loadingLocations=signal(false);readonly loadingRecipients=signal(false);readonly saving=signal(false);readonly error=signal<string|null>(null);
 readonly requestType=signal('GENERAL');readonly title=signal('');readonly description=signal('');readonly priority=signal<RequestPriority>('NORMAL');readonly objectId=signal('');readonly assignedTo=signal('');readonly dueAt=signal('');
 readonly routingMode=signal<RequestRoutingMode>('MANAGER_QUEUE');
 readonly requestTypes=[['GENERAL','General'],['INVENTORY_CHECK','Inventory check'],['STOCK_COUNT','Stock count'],['RECEIPT_REVIEW','Receipt review'],['ORDER_REVIEW','Order review'],['HELD_STOCK_ACTION','Held stock action'],['SUPPLIER_FOLLOW_UP','Supplier follow-up'],['DOCUMENT_REQUEST','Document request'],['DATA_CORRECTION','Data correction'],['TECHNICAL_ISSUE','Technical issue']] as const;
 async ngOnInit(){if(this.role()==='SELLER')return;this.routingMode.set('ADMIN_QUEUE');this.loadingLocations.set(true);const r=await this.svc.loadLocations();this.loadingLocations.set(false);if(r.error){this.error.set(r.error);return;}this.locations.set(r.items);const remembered=typeof localStorage!=='undefined'?localStorage.getItem('stockflow.activeObjectId'):null;const initial=r.items.find(o=>o.id===remembered)?.id??r.items[0]?.id??'';this.objectId.set(initial);if(initial)await this.onLocationChange(initial);}
 async onLocationChange(id:string){this.objectId.set(id);this.assignedTo.set('');this.recipients.set([]);if(!id)return;if(typeof localStorage!=='undefined')localStorage.setItem('stockflow.activeObjectId',id);this.loadingRecipients.set(true);const r=await this.svc.loadRecipients(id);this.loadingRecipients.set(false);if(r.error){this.error.set(r.error);return;}this.recipients.set(r.items);}
 chooseRoute(mode:RequestRoutingMode){this.routingMode.set(mode);if(mode!=='DIRECT')this.assignedTo.set('');}
 selectPerson(id:string){this.routingMode.set('DIRECT');this.assignedTo.set(id);}
 async save(){this.error.set(null);const title=this.title().trim();if(title.length<3){this.error.set('Add a title with at least 3 characters.');return;}if(this.role()!=='SELLER'&&!this.objectId()){this.error.set('Choose a location.');return;}if(this.routingMode()==='DIRECT'&&!this.assignedTo()){this.error.set('Choose a recipient.');return;}let due:string|null=null;if(this.dueAt()){const d=new Date(this.dueAt());if(Number.isNaN(d.getTime())||d<=new Date()){this.error.set('Due date must be in the future.');return;}due=d.toISOString();}this.saving.set(true);const r=await this.svc.create({requestType:this.requestType(),title,description:this.description().trim()||null,routingMode:this.routingMode(),objectId:this.role()==='SELLER'?null:this.objectId(),assignedTo:this.routingMode()==='DIRECT'?this.assignedTo():null,priority:this.priority(),dueAt:due});this.saving.set(false);if(r.error){this.error.set(r.error);this.toast.error(r.error);return;}this.toast.success(`${r.requestNumber??'Request'} created.`);this.created.emit();}
}
