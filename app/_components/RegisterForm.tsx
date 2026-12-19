"use client";
import BrandLogo from './BrandLogo';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { normalizePhone, isValidPhone, isValidEmail } from '@/lib/register-otp';

// Ba màn hình của quy trình: nhập SĐT -> nhập mã OTP -> nhập thông tin tài khoản.
type Step = 'phone' | 'otp' | 'info';

// Lỗi của từng ô trong form bước 7 (chuỗi rỗng = không lỗi).
interface InfoErrors {
  name: string;
  email: string;
  password: string;
  confirmation: string;
}

// Dữ liệu server trả về (mỗi API chỉ dùng một vài trường).
interface ApiResult {
  message?: string;
  field?: string;            // ô bị lỗi
  code?: string;             // 'PHONE_REGISTERED' | 'OTP_REQUIRED'
  phone?: string;
  token?: string;
  resendAfterSeconds?: number;
  demoCode?: string | null;
}

const NO_ERRORS: InfoErrors = { name: '', email: '', password: '', confirmation: '' };
const ERROR_STYLE = { color: '#dc2626', fontSize: 14 };

// Gọi API đăng ký, trả về mã trạng thái và dữ liệu.
async function callApi(action: string, body: object) {
  const response = await fetch('/api/auth/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data: ApiResult = {};
  try {
    data = await response.json();
  } catch {
    data = { message: 'Máy chủ phản hồi không hợp lệ. Vui lòng thử lại.' };
  }
  return { ok: response.ok, data };
}

// Kiểm tra form thông tin ở trình duyệt (bước 8), trả về lỗi của từng ô.
function checkInfo(name: string, email: string, password: string, confirmation: string): InfoErrors {
  const errors: InfoErrors = { ...NO_ERRORS };
  if (!name.trim()) {
    errors.name = 'Vui lòng nhập họ tên.';
  }
  if (!email.trim()) {
    errors.email = 'Vui lòng nhập email.';
  } else if (!isValidEmail(email.trim())) {
    errors.email = 'Email không đúng định dạng.';
  }
  if (!password) {
    errors.password = 'Vui lòng nhập mật khẩu.';
  } else if (password.length < 8 || password.length > 128) {
    errors.password = 'Mật khẩu phải có từ 8 đến 128 ký tự.';
  }
  if (!confirmation) {
    errors.confirmation = 'Vui lòng nhập lại mật khẩu.';
  } else if (password !== confirmation) {
    errors.confirmation = 'Mật khẩu nhập lại chưa khớp.';
  }
  return errors;
}

// Form đăng ký tài khoản khách hàng có xác thực số điện thoại bằng mã OTP.
export default function RegisterForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('phone');
  const [busy, setBusy] = useState(false);
  const [redirecting, setRedirecting] = useState(false); // đang chờ chuyển trang: khóa mọi nút
  const [notice, setNotice] = useState('');              // thông báo chung (thành công / lỗi)
  const [noticeIsError, setNoticeIsError] = useState(false);

  // Bước 1–4: số điện thoại
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');

  // Bước 5–6: mã OTP
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0); // còn bao nhiêu giây mới được gửi lại mã
  const [demoCode, setDemoCode] = useState('');          // chỉ có khi bật chế độ demo

  // Bước 7–9: thông tin tài khoản
  const [verifiedPhone, setVerifiedPhone] = useState('');
  const [token, setToken] = useState(''); // chứng nhận đã xác thực OTP, gửi kèm khi đăng ký
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [infoErrors, setInfoErrors] = useState<InfoErrors>(NO_ERRORS);

  // Đếm ngược thời gian chờ gửi lại mã, mỗi giây giảm 1.
  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = setTimeout(() => setResendSeconds(resendSeconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  function showNotice(text: string, isError: boolean) {
    setNotice(text);
    setNoticeIsError(isError);
  }

  // Hiện thông báo, chờ một chút cho khách đọc rồi chuyển trang.
  function redirectAfter(text: string, isError: boolean, path: string, delay: number) {
    showNotice(text, isError);
    setRedirecting(true);
    setTimeout(() => {
      router.replace(path);
      router.refresh();
    }, delay);
  }

  // Bước 4 (và "Gửi lại mã"): yêu cầu server gửi mã OTP. Trả về true nếu gửi được.
  async function requestOtp(phoneToSend: string) {
    const { ok, data } = await callApi('register-send-otp', { phone: phoneToSend });
    // Bước 3: số điện thoại đã có tài khoản -> báo rồi chuyển sang trang đăng nhập.
    if (data.code === 'PHONE_REGISTERED') {
      setPhoneError('');
      redirectAfter('Số điện thoại đã được đăng ký', true, '/login', 2000);
      return false;
    }
    if (!ok) {
      const message = data.message ?? 'Không gửi được mã OTP. Vui lòng thử lại.';
      if (data.field === 'phone') {
        setPhoneError(message);
      } else {
        setCodeError(message);
        showNotice(message, true);
      }
      return false;
    }
    setDemoCode(data.demoCode ?? '');
    setResendSeconds(data.resendAfterSeconds ?? 60);
    showNotice(data.message ?? '', false);
    return true;
  }

  // Bước 1–2: khách nhấn "Tiếp tục" sau khi nhập số điện thoại.
  async function submitPhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || redirecting) return;
    // Bước 2: kiểm tra số điện thoại ngay trên trình duyệt.
    const cleaned = normalizePhone(phone);
    if (!cleaned) {
      setPhoneError('Vui lòng nhập số điện thoại.');
      return;
    }
    if (!isValidPhone(cleaned)) {
      setPhoneError('Số điện thoại không hợp lệ (gồm 10 chữ số, bắt đầu bằng 0).');
      return;
    }
    setPhoneError('');
    setNotice('');
    setBusy(true);
    try {
      const sent = await requestOtp(cleaned);
      // Bước 5: gửi mã thành công thì chuyển sang ô nhập mã OTP.
      if (sent) {
        setPhone(cleaned);
        setCode('');
        setCodeError('');
        setStep('otp');
      }
    } catch {
      setPhoneError('Không thể kết nối máy chủ. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  // Bước 6: kiểm tra mã OTP.
  async function submitOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || redirecting) return;
    const cleanedCode = code.trim();
    if (!/^\d{6}$/.test(cleanedCode)) {
      setCodeError('Vui lòng nhập mã OTP gồm 6 chữ số.');
      return;
    }
    setCodeError('');
    setNotice('');
    setBusy(true);
    try {
      const { ok, data } = await callApi('register-verify-otp', { phone, code: cleanedCode });
      if (!ok || !data.token) {
        // Sai hoặc hết hạn: ở lại bước 5 để nhập lại hoặc gửi lại mã.
        setCodeError(data.message ?? 'Mã OTP sai hoặc đã hết hạn');
        return;
      }
      // Bước 7: xác thực xong, chuyển sang form thông tin tài khoản.
      setVerifiedPhone(phone);
      setToken(data.token);
      setDemoCode('');
      setInfoErrors(NO_ERRORS);
      setStep('info');
    } catch {
      setCodeError('Không thể kết nối máy chủ. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  // "Gửi lại mã": quay lại bước 4, mã cũ hết hiệu lực.
  async function resendOtp() {
    if (busy || redirecting || resendSeconds > 0) return;
    setCodeError('');
    setBusy(true);
    try {
      const sent = await requestOtp(phone);
      if (sent) {
        setCode('');
      }
    } catch {
      setCodeError('Không thể kết nối máy chủ. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  // Quay lại bước 1 để nhập số điện thoại khác.
  function changePhone() {
    if (busy || redirecting) return;
    setStep('phone');
    setCode('');
    setCodeError('');
    setDemoCode('');
    setNotice('');
  }

  // Bước 8–10: kiểm tra thông tin, tạo tài khoản rồi chuyển về trang chủ.
  async function submitInfo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || redirecting) return;
    // Bước 8: kiểm tra ở trình duyệt, lỗi hiện ngay dưới ô bị sai.
    const errors = checkInfo(name, email, password, confirmation);
    setInfoErrors(errors);
    if (errors.name || errors.email || errors.password || errors.confirmation) {
      return;
    }
    setNotice('');
    setBusy(true);
    try {
      // Bước 9: server kiểm tra lại và lưu tài khoản.
      const { ok, data } = await callApi('register', {
        phone: verifiedPhone, token, name, email, password, confirmation,
      });
      if (!ok) {
        const message = data.message ?? 'Không thể đăng ký. Vui lòng thử lại.';
        if (data.code === 'OTP_REQUIRED') {
          // Hết hạn xác thực: quay lại bước 1 để xác thực lại số điện thoại.
          setStep('phone');
          setToken('');
          showNotice(message, true);
        } else if (data.code === 'PHONE_REGISTERED') {
          redirectAfter('Số điện thoại đã được đăng ký', true, '/login', 2000);
        } else if (data.field === 'name' || data.field === 'email' || data.field === 'password' || data.field === 'confirmation') {
          setInfoErrors({ ...NO_ERRORS, [data.field]: message });
        } else {
          showNotice(message, true);
        }
        return;
      }
      // Bước 10: báo thành công rồi về trang chủ (đã được đăng nhập sẵn).
      redirectAfter('Đăng ký tài khoản thành công', false, '/', 1800);
    } catch {
      showNotice('Không thể kết nối máy chủ. Vui lòng thử lại.', true);
    } finally {
      setBusy(false);
    }
  }

  const locked = busy || redirecting;

  let title = 'Đăng ký';
  if (step === 'otp') {
    title = 'Xác thực số điện thoại';
  } else if (step === 'info') {
    title = 'Thông tin tài khoản';
  }

  let resendText = 'Gửi lại mã';
  if (resendSeconds > 0) {
    resendText = `Gửi lại mã (${resendSeconds}s)`;
  }

  return <main className="account-screen"><section className="account-card"><Link className="account-brand" href="/" aria-label="Funtrip — Trang chủ"><BrandLogo/></Link><h1>{title}</h1>

    {/* Bước 1–2: nhập số điện thoại */}
    {step === 'phone' && <form method="post" onSubmit={submitPhone} noValidate>
      <label>Số điện thoại<input name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={phone} disabled={locked} aria-invalid={!!phoneError} onChange={event => { setPhone(event.target.value); setPhoneError(''); }}/>
        {phoneError && <span role="alert" style={ERROR_STYLE}>{phoneError}</span>}
      </label>
      <button className="account-button" disabled={locked}>{busy ? 'Đang kiểm tra...' : 'Tiếp tục'}</button>
    </form>}

    {/* Bước 5–6: nhập mã OTP */}
    {step === 'otp' && <form method="post" onSubmit={submitOtp} noValidate>
      <p>Nhập mã OTP gồm 6 chữ số đã gửi đến số <strong>{phone}</strong>.</p>
      {demoCode && <p role="note">Chế độ demo – mã OTP: <strong>{demoCode}</strong></p>}
      <label>Mã OTP<input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} disabled={locked} aria-invalid={!!codeError} onChange={event => { setCode(event.target.value.replace(/\D/g, '')); setCodeError(''); }}/>
        {codeError && <span role="alert" style={ERROR_STYLE}>{codeError}</span>}
      </label>
      <button className="account-button" disabled={locked}>{busy ? 'Đang xác nhận...' : 'Xác nhận'}</button>
      <button type="button" className="account-button" disabled={locked || resendSeconds > 0} onClick={() => void resendOtp()}>{resendText}</button>
      <button type="button" className="account-button" disabled={locked} onClick={changePhone}>Đổi số điện thoại</button>
    </form>}

    {/* Bước 7–9: nhập thông tin tài khoản */}
    {step === 'info' && <form method="post" onSubmit={submitInfo} noValidate>
      <label>Họ và tên<input name="name" autoComplete="name" maxLength={200} value={name} disabled={locked} aria-invalid={!!infoErrors.name} onChange={event => { setName(event.target.value); setInfoErrors({ ...infoErrors, name: '' }); }}/>
        {infoErrors.name && <span role="alert" style={ERROR_STYLE}>{infoErrors.name}</span>}
      </label>
      <label>Email<input name="email" type="email" autoComplete="email" maxLength={200} value={email} disabled={locked} aria-invalid={!!infoErrors.email} onChange={event => { setEmail(event.target.value); setInfoErrors({ ...infoErrors, email: '' }); }}/>
        {infoErrors.email && <span role="alert" style={ERROR_STYLE}>{infoErrors.email}</span>}
      </label>
      <label>Mật khẩu<input name="password" type="password" autoComplete="new-password" maxLength={128} value={password} disabled={locked} aria-invalid={!!infoErrors.password} onChange={event => { setPassword(event.target.value); setInfoErrors({ ...infoErrors, password: '' }); }}/>
        {infoErrors.password && <span role="alert" style={ERROR_STYLE}>{infoErrors.password}</span>}
      </label>
      <label>Xác nhận mật khẩu<input name="confirmation" type="password" autoComplete="new-password" maxLength={128} value={confirmation} disabled={locked} aria-invalid={!!infoErrors.confirmation} onChange={event => { setConfirmation(event.target.value); setInfoErrors({ ...infoErrors, confirmation: '' }); }}/>
        {infoErrors.confirmation && <span role="alert" style={ERROR_STYLE}>{infoErrors.confirmation}</span>}
      </label>
      <button className="account-button" disabled={locked}>{busy ? 'Đang đăng ký...' : 'Đăng ký'}</button>
    </form>}

    {notice && <p role={noticeIsError ? 'alert' : 'status'} style={noticeIsError ? { color: '#dc2626' } : undefined}>{notice}</p>}
    <nav aria-label="Tài khoản"><Link href="/login">Quay lại đăng nhập</Link></nav>
  </section></main>;
}
