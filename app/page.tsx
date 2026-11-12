import Link from "next/link";

export default function Home() {
  return (
    <main className="account-screen">
      <section className="account-card">
        <p className="account-brand">FunTrip</p>
        <h1>Đặt vé xe khách</h1>
        <Link className="account-button" href="/login">Đăng nhập</Link>
        <Link href="/register">Tạo tài khoản</Link>
      </section>
    </main>
  );
}
