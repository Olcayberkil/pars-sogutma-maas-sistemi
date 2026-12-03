"use client";
export default function Logout() {
  return <main style={{ padding: 40 }}><h1>Oturumu kapat</h1><form action="/api/auth/logout" method="POST"><button className="btn primary" type="submit">Çıkış yap</button></form><a href="/">Uygulamaya dön</a></main>;
}
