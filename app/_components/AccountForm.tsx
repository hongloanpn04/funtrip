"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

const titles = {
  login: "Đăng nhập",
  register: "Đăng ký",
  reset: "Quên mật khẩu",
};

export default function AccountForm({ mode }: { mode: keyof typeof titles }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const isLogin = mode === "login";
  const isRegister = mode === "register";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);

    if (isLogin) {
      router.push(fields.get("role") === "admin" ? "/admin" : "/customer");
      return;
    }

    if (isRegister && fields.get("password") !== fields.get("confirmation")) {
      setMessage("Mật khẩu nhập lại chưa khớp.");
      return;
    }

    setMessage(isRegister
      ? "Biểu mẫu hợp lệ. Tính năng tạo tài khoản cần kết nối máy chủ."
      : "Tính năng gửi email đặt lại mật khẩu cần kết nối máy chủ.");
  }

  return (
    <main className="account-screen">
      <section className="account-card">
        <Link className="account-brand" href="/">FunTrip</Link>
        <h1>{titles[mode]}</h1>
        {isLogin && <p>Chọn vai trò để xem giao diện. Bạn có thể dùng thông tin bất kỳ.</p>}
        <form method="post" onSubmit={submit} onChange={() => setMessage("")}>
          {mode !== "reset" && <label>
            {isLogin ? "Email hoặc tên đăng nhập" : "Tên đăng nhập"}
            <input name="username" autoComplete="username" required />
          </label>}
          {!isLogin && <label>
            Email
            <input type="email" name="email" autoComplete="email" required />
          </label>}
          {mode !== "reset" && <label>
            Mật khẩu
            <input type="password" name="password" autoComplete={isLogin ? "current-password" : "new-password"}
              minLength={isRegister ? 8 : undefined} required />
          </label>}
          {isRegister && <label>
            Nhập lại mật khẩu
            <input type="password" name="confirmation" autoComplete="new-password" minLength={8} required />
          </label>}
          {isLogin && <label>
            Vai trò
            <select name="role" defaultValue="customer">
              <option value="customer">Khách hàng</option>
              <option value="admin">Quản trị viên</option>
            </select>
          </label>}
          <button className="account-button" type="submit">
            {mode === "reset" ? "Gửi yêu cầu" : titles[mode]}
          </button>
          {message && <p role="status">{message}</p>}
        </form>
        <nav aria-label="Tài khoản">
          {isLogin ? <>
            <Link href="/forgot-password">Quên mật khẩu?</Link>
            <Link href="/register">Đăng ký</Link>
          </> : <Link href="/login">Quay lại đăng nhập</Link>}
        </nav>
      </section>
    </main>
  );
}
