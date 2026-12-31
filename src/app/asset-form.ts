import { Component, OnInit, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Asset, AssetKind } from './models';
import { newId } from './store';
import { isoDate } from './dates';
import { KINDS, kindOf } from './wealth-maths';

@Component({
  selector: 'app-asset-form',
  imports: [FormsModule],
  template: `
    <form class="card form" (ngSubmit)="submit()" #f="ngForm">
      <h2>{{ asset() ? 'Edit ' + asset()!.name : 'Add something you own' }}</h2>
      <div class="grid">
        <label>Type
          <select name="kind" [ngModel]="m.kind" (ngModelChange)="setKind($event)">
            @for (k of kinds; track k.id) { <option [value]="k.id">{{ k.label }}</option> }
          </select>
          <small>{{ kindOf(m.kind).hint }}</small>
        </label>
        <label>Name
          <input name="name" [(ngModel)]="m.name" required placeholder="e.g. Index fund" />
        </label>
        <label>Value today (₹)
          <input name="value" type="number" inputmode="decimal" min="0" [(ngModel)]="m.value" required />
        </label>
        @if (m.kind !== 'property' && m.kind !== 'other') {
          <label>Amount you put in (₹, optional)
            <input name="invested" type="number" inputmode="decimal" min="0" [(ngModel)]="m.invested" />
            <small>Used to show your gain or loss.</small>
          </label>
          <label>Added each month (₹, optional)
            <input name="monthly" type="number" inputmode="decimal" min="0" [(ngModel)]="m.monthly" />
            <small>SIP, PF or other regular saving. For PF, include your employer's share.</small>
          </label>
        }
        <label class="check"><input type="checkbox" name="retire" [(ngModel)]="m.retire" /> Count towards retirement</label>
      </div>
      <div class="actions">
        <button type="button" class="ghost" (click)="cancel.emit()">Cancel</button>
        <button type="submit" class="primary" [disabled]="f.invalid">Save</button>
      </div>
      @if (asset()) { <button type="button" class="link danger delete" (click)="remove.emit()">Delete this</button> }
    </form>
  `,
})
export class AssetForm implements OnInit {
  readonly asset = input<Asset | null>(null);
  readonly saved = output<Asset>();
  readonly cancel = output<void>();
  readonly remove = output<void>();
  protected readonly kinds = KINDS;
  protected readonly kindOf = kindOf;
  m!: { kind: AssetKind; name: string; value: number | null; invested: number | null; monthly: number | null; retire: boolean };

  ngOnInit() {
    const a = this.asset();
    this.m = a
      ? { kind: a.kind, name: a.name, value: a.value, invested: a.invested ?? null, monthly: a.monthly || null, retire: a.retire }
      : { kind: 'equity', name: '', value: null, invested: null, monthly: null, retire: true };
  }

  setKind(kind: AssetKind) {
    this.m.kind = kind;
    this.m.retire = kindOf(kind).retire;
  }

  submit() {
    const invests = this.m.kind !== 'property' && this.m.kind !== 'other';
    const amount = (v: number | null) => Math.max(0, Number(v) || 0);
    this.saved.emit({
      id: this.asset()?.id ?? newId(),
      kind: this.m.kind,
      name: this.m.name.trim() || kindOf(this.m.kind).label,
      value: amount(this.m.value),
      invested: invests && this.m.invested ? amount(this.m.invested) : null,
      monthly: invests ? amount(this.m.monthly) : 0,
      retire: this.m.retire,
      updatedOn: isoDate(),
    });
  }
}
