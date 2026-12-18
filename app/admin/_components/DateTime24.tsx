'use client';
import { todayInVietnam } from '@/lib/dates';

// ===== Danh sách lựa chọn =====

// Giờ: '00' đến '23'.
const hours: string[] = [];
for (let i = 0; i < 24; i++) {
  hours.push(String(i).padStart(2, '0'));
}

// Phút: bước 5 phút, '00', '05', ... '55'.
const minutes: string[] = [];
for (let i = 0; i < 12; i++) {
  minutes.push(String(i * 5).padStart(2, '0'));
}

// ===== Tách giá trị =====

// Tách chuỗi 'YYYY-MM-DDTHH:mm' thành ngày, giờ, phút.
// Phần nào thiếu thì dùng mặc định: ngày '', giờ '00', phút '00'.
function splitDateTime(value: string) {
  const [date = '', time = '00:00'] = value.split('T');
  const [hour = '00', minute = '00'] = time.split(':');
  return { date, hour, minute };
}

interface DateTime24Props {
  value: string;                     // dạng 'YYYY-MM-DDTHH:mm', hoặc '' khi chưa chọn
  onChange: (value: string) => void;
  label: string;
  minDate?: string;                  // ngày nhỏ nhất được chọn, dạng 'YYYY-MM-DD'
}

// Ô chọn ngày + giờ (24 giờ) + phút (bước 5 phút).
export default function DateTime24({ value, onChange, label, minDate = '' }: DateTime24Props) {
  const { date, hour, minute } = splitDateTime(value);

  // Ngày nhỏ nhất: lấy ngày lớn hơn giữa minDate và hôm nay (giờ Việt Nam).
  // Hai chuỗi cùng dạng 'YYYY-MM-DD' nên so sánh chuỗi cũng là so sánh ngày.
  const today = todayInVietnam();
  let minimum = today;
  if (minDate > today) {
    minimum = minDate;
  }

  // Đổi ngày: giữ giờ, phút hiện tại; xóa ngày thì xóa luôn cả giá trị.
  function changeDate(newDate: string) {
    if (newDate) {
      onChange(`${newDate}T${hour}:${minute}`);
    } else {
      onChange('');
    }
  }

  // Đổi giờ: giữ ngày và phút.
  function changeHour(newHour: string) {
    onChange(`${date}T${newHour}:${minute}`);
  }

  // Đổi phút: giữ ngày và giờ.
  function changeMinute(newMinute: string) {
    onChange(`${date}T${hour}:${newMinute}`);
  }

  // Phút đang lưu không nằm trong bước 5 phút (ví dụ '07'): vẫn hiện để không mất giá trị cũ.
  const isOddMinute = !minutes.includes(minute);

  return <div className="ft-datetime24">
    <input type="date" aria-label={`${label} - Ngày`} value={date} min={minimum}
      onChange={event => changeDate(event.target.value)} />
    <div className="ft-time24">
      <div><span>Giờ (00–23)</span>
        <select aria-label={`${label} - Giờ`} value={hour} disabled={!date}
          onChange={event => changeHour(event.target.value)}>
          {hours.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
      <span className="ft-time24-separator" aria-hidden="true">:</span>
      <div><span>Phút</span>
        <select aria-label={`${label} - Phút`} value={minute} disabled={!date}
          onChange={event => changeMinute(event.target.value)}>
          {/* Giữ nguyên phút lẻ đang có cho đến khi quản trị viên chọn phút khác. */}
          {isOddMinute && <option value={minute} disabled>{minute}</option>}
          {minutes.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
    </div>
  </div>;
}
