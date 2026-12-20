'use client';
import { useEffect, useRef, useState } from 'react';
import BankSelect from './BankSelect';

export default function RefundRecipientFields({ disabled = false, className }: { disabled?: boolean; className?: string }) {
  const [bankBin, setBankBin] = useState(''), [accountNumber, setAccountNumber] = useState('');
  const [available, setAvailable] = useState<boolean>();
  const [manualName, setManualName] = useState('');
  const [result, setResult] = useState<{bankBin:string;accountNumber:string;accountName:string}>();
  const [message, setMessage] = useState(''), [retry, setRetry] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const automatic = available !== false;
  const verified = result?.bankBin === bankBin && result?.accountNumber === accountNumber ? result.accountName : '';

  useEffect(() => {
    input.current?.setCustomValidity(automatic && !verified ? 'Vui lòng chờ tra cứu đúng tên chủ tài khoản trước khi tiếp tục.' : '');
  }, [automatic, verified, bankBin, accountNumber]);

  useEffect(() => {
    if (!available || !bankBin || !/^\d{6,19}$/.test(accountNumber)) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setMessage('Đang tra cứu tên chủ tài khoản…');
      try {
        const response = await fetch('/api/bank-account/lookup', { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bankBin, accountNumber }) });
        const data = await response.json();
        if (!response.ok) throw Error(data.message ?? 'Không tra được tên chủ tài khoản.');
        if (controller.signal.aborted) return;
        setResult(data);setMessage('Đã tra cứu tên chủ tài khoản. Vui lòng kiểm tra trước khi xác nhận.');
      } catch (error) {
        if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Chưa tra được tên chủ tài khoản.');
      }
    }, 600);
    return () => { window.clearTimeout(timer);controller.abort(); };
  }, [bankBin, accountNumber, available, retry]);

  function clearResult() { setResult(undefined);setManualName('');setMessage(''); }
  return <>
    <BankSelect className={className} disabled={disabled} onAvailabilityChange={setAvailable} onChange={bin => { clearResult();setBankBin(bin); }}/>
    <label className={className}><span>Số tài khoản nhận</span><input ref={input} name="accountNumber" value={accountNumber} onChange={event => { clearResult();setAccountNumber(event.target.value.trim()); }} autoComplete="off" inputMode={automatic ? 'numeric' : 'text'} minLength={automatic ? 6 : 1} maxLength={19} pattern={automatic ? '[0-9]{6,19}' : '[A-Za-z0-9]{1,19}'} required disabled={disabled}/></label>
    <label className={className}><span>Tên chủ tài khoản nhận</span><input name="accountName" value={automatic ? verified : manualName} onChange={event => setManualName(event.target.value)} readOnly={automatic} placeholder={automatic ? 'Tự hiển thị sau khi tra cứu' : 'Nhập đúng tên chủ tài khoản'} autoComplete="off" maxLength={80} required disabled={disabled}/></label>
    <div style={{gridColumn:'1 / -1'}}>
      {available === false ? <p role="status">Chưa bật tra cứu tự động. Vui lòng nhập tên chủ tài khoản và kiểm tra lại trước khi gửi.</p> : <>
        <p role="status" aria-live="polite">{message || (available === undefined ? 'Đang kiểm tra dịch vụ tra cứu…' : 'Chọn ngân hàng và nhập số tài khoản để tự tra tên chủ tài khoản.')}</p>
        {message && !verified && <button type="button" disabled={disabled} onClick={() => { setMessage('');setRetry(value => value + 1); }}>Tra cứu lại</button>}
      </>}
    </div>
  </>;
}
