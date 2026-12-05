'use client';
import { todayInVietnam } from '@/lib/dates';

const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const minutes = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

export default function DateTime24({ value, onChange, label, minDate = '' }: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  minDate?: string;
}) {
  const [date = '', time = '00:00'] = value.split('T');
  const [hour = '00', minute = '00'] = time.split(':');
  const today = todayInVietnam(), minimum = minDate > today ? minDate : today;

  return <div className="ft-datetime24">
    <input type="date" aria-label={`${label} - Ngày`} value={date} min={minimum}
      onChange={event => onChange(event.target.value ? `${event.target.value}T${hour}:${minute}` : '')} />
    <div className="ft-time24">
      <div><span>Giờ (00–23)</span>
        <select aria-label={`${label} - Giờ`} value={hour} disabled={!date}
          onChange={event => onChange(`${date}T${event.target.value}:${minute}`)}>
          {hours.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
      <span className="ft-time24-separator" aria-hidden="true">:</span>
      <div><span>Phút</span>
        <select aria-label={`${label} - Phút`} value={minute} disabled={!date}
          onChange={event => onChange(`${date}T${hour}:${event.target.value}`)}>
          {/* Preserve an existing odd-minute value until the administrator changes it. */}
          {!minutes.includes(minute) && <option value={minute} disabled>{minute}</option>}
          {minutes.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
    </div>
  </div>;
}
