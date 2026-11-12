import Link from "next/link";

export default function CustomerPage() {
  return (
    <main className="account-screen">
      <section className="account-card">
        <Link className="account-brand" href="/">FunTrip</Link>
        <h1>Trang khách hàng</h1>
        <p>Tính năng đặt vé đang được phát triển.</p>
        <Link href="/login">Quay lại đăng nhập</Link>
      </section>
    </main>
  );
}
