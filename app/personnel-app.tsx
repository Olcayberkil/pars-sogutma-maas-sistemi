"use client";

import { useState, useEffect, useRef, useCallback, type ReactNode, type FormEvent } from "react";
import { LayoutDashboard, Users, UserCog, KeyRound, Trash2, Phone, Copy, Landmark, SlidersHorizontal, Plus, ArrowUpRight, ArrowRight, ChevronRight, Search, X, Clock3, MapPin, Wallet, CircleAlert, Check, ShieldCheck, Menu, LogOut, RefreshCw, Pencil, CalendarDays, Building2, Calculator, History, LoaderCircle, UserPlus, CircleCheck, Snowflake, FolderClock, CalendarX2, Archive, PanelLeftClose, PanelLeftOpen, Command, ArrowDownToLine, HandCoins as HandCoinsIcon } from "lucide-react";
import type { Employee, EmployeeForm, WageHistory } from "@/lib/personnel-types";
import { newId } from "@/lib/new-id";
import { api } from "@/lib/client-api";
import OvertimeRateFields from "@/components/overtime-rate-fields";
import ThemeToggle from "@/components/theme-toggle";
import FieldDayAmountInput from "@/components/field-day-amount-input";
import { parseMultiplier, multiplierInput, rateDescription, internalOvertimeKurus } from "@/lib/internal-rate";
import Modal from "@/components/app-modal";
import MonthlyWorkspace from "./monthly-workspace";
import FinanceWorkspace from "./finance-workspace";
import AbsenceWorkspace from "./absence-workspace";
import ReportsWorkspace from "./reports-workspace";
import BackupWorkspace from "./backup-workspace";
import UsersWorkspace from "./users-workspace";
import DashboardFinance from "./dashboard-finance";
import EmployeeAccountDialog from "@/components/employee-account-dialog";
import WageAlertsPanel from "@/components/wage-alerts";
import { money, inputMoney, formatMoneyInput, parseMoneyKurus, parseHoursToMinutes, calculateOvertime, currentMonth, todayIstanbul, displayDate } from "@/lib/payroll";

type View = "overview" | "employees" | "rules" | "payroll" | "overtime" | "advances" | "payments" | "reports" | "absences" | "backups" | "users";
type Props = { user: { displayName: string; email: string; role?: string } | null; signInUrl: string; signOutUrl: string };
const viewNames: Record<View, string> = { overview: "Genel bakış", employees: "Personeller", rules: "Ücret kuralları", payroll: "Aylık maaşlar", overtime: "Mesai kayıtları", advances: "Avanslar", payments: "Ödemeler", reports: "Raporlar", absences: "İzin ve puantaj", backups: "Yedekleme", users: "Kullanıcılar" };
const navigationItems: { key: View; label: string; icon: typeof Users }[] = [
  { key: "overview", label: "Genel bakış", icon: LayoutDashboard },
  { key: "employees", label: "Personeller", icon: Users },
  { key: "payroll", label: "Aylık maaşlar", icon: Wallet },
  { key: "overtime", label: "Mesai kayıtları", icon: Clock3 },
  { key: "absences", label: "İzin ve puantaj", icon: CalendarX2 },
  { key: "advances", label: "Avanslar", icon: HandCoinsIcon },
  { key: "payments", label: "Ödemeler", icon: CircleCheck },
  { key: "reports", label: "Raporlar", icon: FolderClock },
  { key: "rules", label: "Ücret kuralları", icon: SlidersHorizontal },
  { key: "backups", label: "Yedekleme", icon: Archive },
  { key: "users", label: "Kullanıcılar", icon: UserCog },
];
const navigationGroups = [
  { label: "ÇALIŞMA ALANI", items: navigationItems.slice(0, 2) },
  { label: "MAAŞ VE PUANTAJ", items: navigationItems.slice(2, 5) },
  { label: "FİNANS VE RAPORLAR", items: navigationItems.slice(5, 8) },
  { label: "YÖNETİM", items: navigationItems.slice(8) },
];
const monthLabel = () => new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "Europe/Istanbul" }).format(new Date());
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("tr-TR");
const formatIbanInput = (raw: string) => {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 26);
  return clean.replace(/(.{4})(?=.)/g, "$1 ");
};

export default function PersonnelApp({ user, signInUrl, signOutUrl }: Props) {
  const isAdmin = user?.role === "admin";
  const [view, setView] = useState<View>("overview");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [collapsedMenu, setCollapsedMenu] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const sidebarRef = useRef<HTMLElement>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(Boolean(user));
  const [loadError, setLoadError] = useState("");
  const [backupChecked, setBackupChecked] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwRepeat, setPwRepeat] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [form, setForm] = useState<EmployeeForm | null>(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<Employee | null>(null);
  const [accountEmployee, setAccountEmployee] = useState<Employee | null>(null);
  const [history, setHistory] = useState<WageHistory[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [toast, setToast] = useState("");
  const [wageAlertRevision, setWageAlertRevision] = useState(0);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("active");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const detailRequest = useRef(0);

  useEffect(() => {
    const queryView = new URLSearchParams(window.location.search).get("view");
    if (queryView === "employees" || queryView === "rules" || queryView === "payroll" || queryView === "overtime" || queryView === "advances" || queryView === "payments" || queryView === "reports" || queryView === "absences" || queryView === "backups" || (queryView === "users" && isAdmin)) setView(queryView);
  }, [isAdmin]);

  useEffect(() => {
    if (!user) return;
    let activeFlag = true;
    api<{ lastExportedAt?: string | null }>("/api/backups/status")
      .then((res) => { if (activeFlag) { setLastBackupAt(res.lastExportedAt ?? null); setBackupChecked(true); } })
      .catch(() => { if (activeFlag) setBackupChecked(true); });
    return () => { activeFlag = false; };
  }, [user]);

  async function submitOwnPassword(event: FormEvent) {
    event.preventDefault();
    if (pwSaving) return;
    setPwError("");
    if (pwNew !== pwRepeat) { setPwError("Yeni şifreler birbiriyle eşleşmiyor."); return; }
    setPwSaving(true);
    try {
      await api("/api/auth/password", { method: "POST", body: JSON.stringify({ currentPassword: pwCurrent, newPassword: pwNew }) });
      setPwOpen(false); setPwCurrent(""); setPwNew(""); setPwRepeat("");
      setToast("Şifreniz güncellendi. Diğer cihazlardaki eski oturumlar kapatıldı.");
    } catch (caught) {
      setPwError(caught instanceof Error ? caught.message : "Şifre güncellenemedi.");
    } finally {
      setPwSaving(false);
    }
  }

  const backupOverdue = backupChecked && employees.length > 0 && (!lastBackupAt || (Date.now() - Date.parse(lastBackupAt)) > 30 * 24 * 60 * 60 * 1000);

  async function confirmDeleteEmployee() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await api(`/api/employees/${encodeURIComponent(deleteTarget.id)}`, { method: "DELETE" });
      setEmployees((prev) => prev.filter((e) => e.id !== deleteTarget.id));
      setDetail(null);
      setToast(`${deleteTarget.fullName} kalıcı olarak silindi.`);
      setDeleteTarget(null);
      setWageAlertRevision((v) => v + 1);
    } catch (caught) {
      setDeleteError(caught instanceof Error ? caught.message : "Personel silinemedi.");
    } finally {
      setDeleting(false);
    }
  }

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
        event.preventDefault(); setCommandQuery(''); setCommandOpen(true); setMobileMenu(false);
      }
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);

  useEffect(() => {
    if (!mobileMenu) return;
    const previous = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    sidebarRef.current?.querySelector<HTMLButtonElement>('button[aria-current="page"]')?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenu(false);
      if (event.key === 'Tab') {
        const buttons = Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>('button, a[href]') ?? []).filter(node => node.offsetParent !== null);
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    const viewport = window.matchMedia('(min-width: 1024px)');
    const widened = () => { if (viewport.matches) setMobileMenu(false); };
    document.addEventListener('keydown', keydown); viewport.addEventListener('change', widened);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', keydown); viewport.removeEventListener('change', widened); previousFocus?.focus(); };
  }, [mobileMenu]);

  function navigateCurrent(next: View) {
    const url = new URL(window.location.href);
    url.searchParams.set('month', currentMonth()); url.searchParams.delete('person'); url.searchParams.delete('wage_row');
    window.history.replaceState({}, '', url); navigate(next);
  }

  function navigate(next: View) {
    setView(next); setMobileMenu(false); setCommandOpen(false);
    const url = new URL(window.location.href);
    if (next === "overview") url.searchParams.delete("view"); else url.searchParams.set("view", next);
    window.history.replaceState({}, "", url);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true); setLoadError("");
    try { const data = await api<{ employees: Employee[] }>("/api/employees"); setEmployees(data.employees); setLastSync(new Date()); }
    catch (error) { setLoadError(error instanceof Error ? error.message : "Kayıtlar yüklenemedi."); }
    finally { setLoading(false); }
  }, [user]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(""), 5000); return () => clearTimeout(timer); }, [toast]);

  const active = employees.filter((employee) => employee.active);
  const incomplete = active.filter((employee) => employee.monthlyNetKurus === null || employee.internalRateKurus === null);
  const baseTotal = active.reduce((sum, employee) => sum + (employee.monthlyNetKurus ?? 0), 0);
  const departments = [...new Set(employees.map((employee) => employee.department).filter(Boolean))].sort((a, b) => a.localeCompare(b, "tr"));
  const filtered = employees.filter((employee) => {
    const statusMatch = filter === "all" || (filter === "active" && employee.active) || (filter === "inactive" && !employee.active) || (filter === "incomplete" && employee.active && (employee.monthlyNetKurus === null || employee.internalRateKurus === null));
    const query = search.trim().toLocaleLowerCase("tr-TR");
    return statusMatch && (!departmentFilter || employee.department === departmentFilter) && (!query || `${employee.fullName} ${employee.department}`.toLocaleLowerCase("tr-TR").includes(query));
  });

  function openNew() { setFormError(""); setForm({ id: newId(), fullName: "", department: "", hireDate: todayIstanbul(), active: true, phone: "", iban: "", notes: "", monthlyNet: "", internalRate: "", internalRateMode: "multiplier", internalMultiplier: "" }); }
  function openEdit(employee: Employee) { setDetail(null); setFormError(""); setForm({ id: employee.id, fullName: employee.fullName, department: employee.department, hireDate: employee.hireDate, active: employee.active, phone: employee.phone || "", iban: employee.iban ? formatIbanInput(employee.iban) : "", notes: employee.notes, monthlyNet: inputMoney(employee.monthlyNetKurus), internalRate: inputMoney(employee.internalRateKurus), internalRateMode: employee.internalRateMode, internalMultiplier: multiplierInput(employee.internalMultiplierBps), version: employee.version }); }
  async function copyIban(iban: string, name: string) {
    try {
      await navigator.clipboard.writeText(iban.replace(/\s+/g, ""));
      setToast(`${name} IBAN numarası kopyalandı.`);
    } catch {
      setToast("IBAN kopyalanamadı; metni seçerek kopyalayın.");
    }
  }

  async function saveEmployee(event: FormEvent) {
    event.preventDefault();
    if (!form || saving) return;
    setFormError("");
    if (!user) { setFormError("Personel kaydetmek için önce güvenli oturum açın."); return; }
    let monthlyNetKurus: number | null, internalRateKurus: number | null, internalMultiplierBps: number | null;
    try {
      monthlyNetKurus = parseMoneyKurus(form.monthlyNet); internalRateKurus = form.internalRateMode === "fixed" ? parseMoneyKurus(form.internalRate) : null; internalMultiplierBps = form.internalRateMode === "multiplier" ? parseMultiplier(form.internalMultiplier) : null;
      if (monthlyNetKurus === 0 || internalRateKurus === 0) throw new Error("Ücret sıfırdan büyük olmalı. Henüz bilinmiyorsa alanı boş bırakın.");
    } catch (error) { setFormError(error instanceof Error ? error.message : "Ücretleri kontrol edin."); return; }
    const { monthlyNet, internalRate, internalMultiplier, ...rest } = form;
    void monthlyNet; void internalRate; void internalMultiplier;
    setSaving(true);
    try {
      const { employee } = await api<{ employee: Employee }>(form.version ? `/api/employees/${form.id}` : "/api/employees", { method: form.version ? "PATCH" : "POST", body: JSON.stringify({ ...rest, monthlyNetKurus, internalRateKurus, internalMultiplierBps }) });
      setWageAlertRevision(value => value + 1);
      setEmployees((current) => [...current.filter((e) => e.id !== employee.id), employee].sort((a, b) => Number(b.active) - Number(a.active) || a.fullName.localeCompare(b.fullName, "tr")));
      window.dispatchEvent(new Event("pars-personnel-updated"));
      setToast(form.version ? "Personel bilgileri güncellendi. Mevcut aylık listeye uygulamak için aylık ücretlerde karttan doldur seçeneğini kullanın." : "Personel kaydı oluşturuldu.");
      setForm(null); setLastSync(new Date()); setFilter(employee.active ? "active" : "inactive"); setSearch(""); setDepartmentFilter(""); navigate("employees");
    } catch (error) { setFormError(error instanceof Error ? error.message : "Kayıt tamamlanamadı."); }
    finally { setSaving(false); }
  }

  function openAccount(employee: Employee) { setDetail(null); setAccountEmployee(employee); }

  async function openDetail(employee: Employee) {
    const requestId = ++detailRequest.current;
    setDetail(employee); setHistory([]); setHistoryError(""); setHistoryLoading(true);
    try { const data = await api<{ employee: Employee; history: WageHistory[] }>(`/api/employees/${employee.id}`); if (requestId === detailRequest.current) { setDetail((current) => current?.id === employee.id ? data.employee : current); setHistory(data.history); } }
    catch (error) { if (requestId === detailRequest.current) setHistoryError(error instanceof Error ? error.message : "Ücret geçmişi yüklenemedi."); }
    finally { if (requestId === detailRequest.current) setHistoryLoading(false); }
  }

  function EmptyEmployees({ isFiltered = false }: { isFiltered?: boolean }) {
    return <div className="empty-state"><div className="empty-illustration"><span className="illustration-dot dot-one" /><span className="illustration-dot dot-two" /><div className="illustration-avatar"><Users size={31} strokeWidth={1.4} /></div><span className="illustration-mini"><Plus size={15} /></span></div><h3>{isFiltered ? "Bu filtrede personel bulunamadı" : "Ekibinizi ekleyerek başlayın"}</h3><p>{isFiltered ? "Başka bir isim arayın veya filtreleri temizleyin." : "Personel bilgilerini, aylık maaşlarını ve şirket içi mesai ücretlerini tek yerde tanımlayın."}</p>{isFiltered ? <button className="btn secondary" onClick={() => { setSearch(""); setFilter("all"); setDepartmentFilter(""); }}>Filtreleri temizle</button> : <button className="btn primary" onClick={openNew}><Plus size={17} /> İlk personeli ekle</button>}</div>;
  }

  function EmployeeList({ rows }: { rows: Employee[] }) {
    return <><div className="table-scroll"><table className="employee-table"><thead><tr><th>Personel</th><th>Bölüm</th><th className="numeric">Aylık net maaş</th><th className="numeric">Şirket içi / saat</th><th>Durum</th><th><span className="sr-only">İşlemler</span></th></tr></thead><tbody>{rows.map((employee, i) => <tr key={employee.id}><td><button className="person-name" onClick={() => void openDetail(employee)}><span className={`avatar tone-${i % 4}`}>{initials(employee.fullName)}</span><span><strong>{employee.fullName}</strong><small>{displayDate(employee.hireDate)} girişli</small></span></button></td><td>{employee.department || <span className="muted">Belirtilmedi</span>}</td><td className="numeric">{employee.monthlyNetKurus === null ? <span className="missing-tag">Tanımlanmadı</span> : <strong>{money(employee.monthlyNetKurus)}</strong>}</td><td className="numeric">{employee.internalRateKurus === null ? <span className="missing-tag">Bekleniyor</span> : <><strong>{money(employee.internalRateKurus)}</strong><small>{rateDescription(employee)}</small></>}</td><td><span className={`status-tag ${employee.active ? "active" : "inactive"}`}><span />{employee.active ? "Aktif" : "Pasif"}</span></td><td><button className="icon-btn" aria-label={`${employee.fullName} hesap özeti`} onClick={() => openAccount(employee)}><Wallet size={16}/></button><button className="icon-btn edit-btn" aria-label={`${employee.fullName} bilgilerini düzenle`} onClick={() => openEdit(employee)}><Pencil size={16} /></button></td></tr>)}</tbody></table></div><div className="mobile-employees">{rows.map((employee, i) => <article className="employee-card" key={employee.id}><div className="employee-card-top"><button className="person-name" onClick={() => void openDetail(employee)}><span className={`avatar tone-${i % 4}`}>{initials(employee.fullName)}</span><span><strong>{employee.fullName}</strong><small>{employee.department || "Bölüm belirtilmedi"}</small></span></button><span className={`status-tag ${employee.active ? "active" : "inactive"}`}><span />{employee.active ? "Aktif" : "Pasif"}</span></div><div className="employee-card-rates"><div><small>Aylık net maaş</small><strong>{money(employee.monthlyNetKurus)}</strong></div><div><small>Şirket içi / saat</small><strong>{money(employee.internalRateKurus)}</strong><small>{rateDescription(employee)}</small></div></div><button className="card-detail-btn" onClick={() => void openDetail(employee)}>Personel detayları <ArrowUpRight size={15} /></button><button className="card-detail-btn" onClick={() => openAccount(employee)}>Tüm ayların hesap özeti <ArrowUpRight size={15}/></button></article>)}</div></>;
  }

  const commandNeedle = commandQuery.trim().toLocaleLowerCase('tr-TR');
  const commandPages = navigationItems.filter(item => (item.key !== "users" || isAdmin) && (!commandNeedle || item.label.toLocaleLowerCase('tr-TR').includes(commandNeedle)));
  const commandPeople = employees.filter(employee => !commandNeedle || `${employee.fullName} ${employee.department}`.toLocaleLowerCase('tr-TR').includes(commandNeedle)).slice(0, 6);

  return <div className={`app-shell pars-ui ${collapsedMenu ? 'sidebar-collapsed' : ''}`}>
    {mobileMenu && <button className="menu-overlay" aria-label="Menüyü kapat" onClick={() => setMobileMenu(false)} />}
    <aside ref={sidebarRef} id="app-navigation" role={mobileMenu ? "dialog" : undefined} aria-modal={mobileMenu ? true : undefined} aria-label="Çalışma alanı menüsü" className={`sidebar ${mobileMenu ? "is-open" : ""}`}>
      <div className="brand"><div className="brand-logo"><img className="brand-logo-full" src="/branding/pars-sogutma-logo.png" alt="Pars Soğutma" width={600} height={107} /><img className="brand-logo-icon" src="/branding/pars-icon.png" alt="Pars Soğutma" width={119} height={119} /></div><button className="sidebar-close icon-btn" aria-label="Menüyü kapat" onClick={() => setMobileMenu(false)}><X size={20}/></button></div>
      <div className="sidebar-content"><nav aria-label="Ana menü">{navigationGroups.map(group => <div className="navigation-group" key={group.label}><p className="nav-eyebrow">{group.label}</p>{group.items.filter(item => item.key !== "users" || isAdmin).map(({ key, label, icon: Icon }) => <button key={key} title={label} aria-label={label} className={`nav-item ${view === key ? 'selected' : ''}`} aria-current={view === key ? 'page' : undefined} onClick={() => navigate(key)}><Icon size={20} strokeWidth={1.7}/><span className="nav-item-label">{label}</span>{key === 'employees' && active.length > 0 && <span className="nav-count">{active.length}</span>}{view === key && <ChevronRight className="nav-selected-chevron" size={15}/>}</button>)}</div>)}</nav></div>
      <div className="sidebar-bottom"><span className="profile-avatar">{user ? initials(user.displayName) : 'P'}</span><div><strong>{user?.displayName || 'Yönetim paneli'}</strong><small>{user ? (isAdmin ? 'Ana yönetici' : 'Kullanıcı hesabı') : 'Oturum açılmadı'}</small></div>{user ? <a href={signOutUrl} target="_top" className="sidebar-logout" aria-label="Çıkış yap" title="Çıkış yap"><LogOut size={18}/></a> : <ShieldCheck size={18}/>}</div>
    </aside>

    <div className="main-shell" inert={mobileMenu || undefined}>
      <header className="topbar"><div className="topbar-left"><button className="icon-btn desktop-menu-toggle" aria-label={collapsedMenu ? 'Menüyü genişlet' : 'Menüyü daralt'} aria-controls="app-navigation" aria-expanded={!collapsedMenu} onClick={() => setCollapsedMenu(value => !value)}>{collapsedMenu ? <PanelLeftOpen size={20}/> : <PanelLeftClose size={20}/>}</button><button className="icon-btn mobile-menu-button" aria-label="Menüyü aç" aria-controls="app-navigation" aria-expanded={mobileMenu} onClick={() => setMobileMenu(true)}><Menu size={22}/></button><button className="global-search-trigger" onClick={() => { setCommandQuery(''); setCommandOpen(true); }} aria-label="Sayfa veya personel ara"><Search size={18}/><span>Sayfa veya personel ara…</span><kbd><Command size={11}/> K</kbd></button></div><div className="topbar-right"><ThemeToggle/>{user ? <div className="topbar-profile"><span className="profile-avatar">{initials(user.displayName)}</span><div><strong>{user.displayName}</strong><small>{isAdmin ? 'Ana yönetici' : 'Kullanıcı'}</small></div><button type="button" className="icon-btn" title="Şifremi değiştir" aria-label="Şifremi değiştir" onClick={() => { setPwError(""); setPwCurrent(""); setPwNew(""); setPwRepeat(""); setPwOpen(true); }}><KeyRound size={16}/></button></div> : <a className="top-signin" href={signInUrl} target="_top">Giriş yap <ArrowUpRight size={15}/></a>}</div></header>
      <main className="main-content" id="main-content">
        <div className="page-location"><button onClick={() => navigate('overview')}>Çalışma alanı</button><ChevronRight size={13}/><span>{viewNames[view]}</span></div>
        <div className="page-heading"><div><h1>{viewNames[view]}</h1><p className="page-description">{view === "overview" ? "Ekibinizin ve bu ayın ödemelerinin güncel görünümü." : view === "employees" ? "Personel bilgilerini ve kişiye özel ücretleri yönetin." : view === "payroll" ? "Aya özel maaşlar, mesailer, primler ve devamsızlık kesintileri." : view === "overtime" ? "Şirket içi saatleri ve saha günlerini tarihleriyle kaydedin." : view === "advances" ? "Verilen avansları tarihleriyle kaydedin ve ilgili maaş ayına bağlayın." : view === "payments" ? "Maaş ödemeleri, avanslar ve personel bazında kalan bakiyeler." : view === "absences" ? "Ücretli ve ücretsiz izinleri, devamsızlıkları ve mesai günlerini takvimde takip edin." : view === "reports" ? "Aylık maaş, mesai ve ödeme dökümlerini Excel veya PDF olarak indirin." : view === "backups" ? "Tüm kayıtlarınızı şifreli yedekleyin ve kontrollü olarak geri getirin." : view === "users" ? "Sisteme giriş yapabilen muhasebe ve ofis kullanıcı hesaplarını yönetin." : "Şirket içi ve saha mesaisinin hesaplama düzeni."}</p></div><div className="heading-actions">{view === 'overview' && <span className="page-date"><CalendarDays size={17}/>{monthLabel()}</span>}{(view === 'overview' || view === 'employees') && <button className="btn primary header-add" onClick={openNew}><Plus size={18}/> Yeni personel</button>}</div></div>

        {!user && <div className="signin-banner"><ShieldCheck size={21} /><div><strong>Kayıtlarınız için güvenli giriş</strong><p>Personel bilgilerini kaydetmek ve tüm cihazlardan görmek için hesabınızla giriş yapın.</p></div><a className="btn secondary" href={signInUrl} target="_top">Giriş yap <ArrowUpRight size={15} /></a></div>}
        {loadError && <div className="error-banner" role="alert"><CircleAlert size={20} /><span>{loadError}</span><button className="text-btn" onClick={() => void load()}>Tekrar dene <RefreshCw size={14} /></button></div>}

        {user && (view === "overview" || view === "employees") && <WageAlertsPanel revision={wageAlertRevision} onOpen={alert => { const url = new URL(window.location.href); url.searchParams.set("month", alert.month); url.searchParams.set("person", alert.employeeId); url.searchParams.set("wage_row", alert.rowId); window.history.replaceState({}, "", url); navigate("payroll"); }}/>}

        {view === "overview" && <>
          {user && backupOverdue && <div className="period-info missing-info" role="status" style={{ marginBottom: 18 }}><Archive size={18}/><div><strong>Aylık yedekleme hatırlatması</strong><p>{lastBackupAt ? `Son şifreli yedek ${new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "Europe/Istanbul" }).format(new Date(lastBackupAt))} tarihinde alındı.` : "Henüz şifreli yedek indirilmedi."} Kayıtlarınızı güvende tutmak için ayda bir şifreli yedek indirmeniz önerilir.</p></div><button className="text-btn" onClick={() => navigate("backups")}>Yedeklemeye git <ArrowUpRight size={14}/></button></div>}
          <DashboardFinance authenticated={Boolean(user)} activeCount={loading || loadError ? null : active.length} onNavigate={navigateCurrent} />
          <div className="overview-grid"><div className="overview-primary">
            {!employees.length && !loading && !loadError && <section className="welcome-card"><div className="welcome-copy"><span className="welcome-chip"><span /> PERSONEL YÖNETİMİ</span><h2>Ekibiniz, tek bir yerde.</h2><p>Önce personellerinizi ekleyin.<br />Maaş ve mesai takibinin temelini birlikte oluşturalım.</p><button className="welcome-link" onClick={openNew}>İlk kaydı oluştur <ArrowUpRight size={17} /></button></div><div className="welcome-art" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="art-id-card"><div className="art-avatar"><Users size={28} strokeWidth={1.3} /></div><div className="art-line art-line-long" /><div className="art-line" /><span className="art-check"><Check size={16} /></span></div><span className="art-floating"><Snowflake size={24} strokeWidth={1.3} /></span></div></section>}
            <section className="panel"><div className="panel-header"><div><h2>Personeller</h2><p>{active.length ? `${active.length} aktif personel kayıtlı` : "Ekibinizin güncel listesi"}</p></div><button className="text-btn" onClick={() => { setFilter("active"); navigate("employees"); }}>Tümünü gör <ArrowRight size={15} /></button></div>{loading ? <LoadingState /> : loadError ? <div className="inline-empty">Personel listesi yüklenemedi.</div> : active.length ? <EmployeeList rows={active.slice(0, 5)} /> : <EmptyEmployees />}</section>
          </div><aside className="overview-secondary"><section className="panel quick-actions-panel"><div className="panel-header"><div><h2>Hızlı işlemler</h2><p>Bu ayın kayıtlarına doğrudan ulaşın</p></div><span className="quick-actions-mark"><Plus size={18}/></span></div><div className="quick-actions-grid">{([{view:'overtime',label:'Mesai kaydı',icon:Clock3},{view:'absences',label:'İzin ve puantaj',icon:CalendarX2},{view:'payments',label:'Ödemeler',icon:Wallet},{view:'reports',label:'Rapor indir',icon:ArrowDownToLine}] as const).map(({view:next,label,icon:Icon}) => <button key={next} onClick={() => navigateCurrent(next)}><span><Icon size={21}/></span><strong>{label}</strong><ArrowUpRight size={13}/></button>)}</div></section></aside></div>
        </>}

        {view === "employees" && <section className="panel personnel-panel"><div className="personnel-toolbar"><div className="tabs" aria-label="Personel durumu">{[{ key: "active", label: "Aktif", count: active.length }, { key: "all", label: "Tümü", count: employees.length }, { key: "inactive", label: "Pasif", count: employees.length - active.length }, { key: "incomplete", label: "Ücreti eksik", count: incomplete.length }].map((tab) => <button key={tab.key} className={filter === tab.key ? "tab active-tab" : "tab"} aria-pressed={filter === tab.key} onClick={() => setFilter(tab.key)}>{tab.label}<span>{loading ? "—" : tab.count}</span></button>)}</div><button className="icon-btn refresh-btn" aria-label="Personel listesini yenile" disabled={loading || !user} onClick={() => void load()}><RefreshCw size={17} className={loading ? "spin" : ""} /></button></div><div className="search-toolbar"><label className="search-box"><Search size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="İsim veya bölüm ara…" aria-label="Personel ara" />{search && <button aria-label="Aramayı temizle" onClick={() => setSearch("")}><X size={15} /></button>}</label><label className="department-select"><SlidersHorizontal size={16} /><select aria-label="Bölüme göre filtrele" value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)}><option value="">Tüm bölümler</option>{departments.map((department) => <option key={department}>{department}</option>)}</select></label></div>{loading ? <LoadingState /> : loadError ? <div className="inline-empty">Kayıtları yüklemek için tekrar deneyin.</div> : filtered.length ? <EmployeeList rows={filtered} /> : <EmptyEmployees isFiltered={employees.length > 0} />}<div className="table-footer"><span>{filtered.length} personel gösteriliyor</span><span><ShieldCheck size={13} /> Personel bilgileri özel erişimdedir</span></div></section>}

        {view === "rules" && <RulesView employees={employees} onAdd={openNew} />}
        {(view === "payroll" || view === "overtime") && <MonthlyWorkspace mode={view} authenticated={Boolean(user)} onChangeView={navigate} onAddEmployee={openNew} onNotice={setToast} />}

        {(view === "advances" || view === "payments") && <FinanceWorkspace mode={view} authenticated={Boolean(user)} onChangeView={navigate} onNotice={setToast} />}
        {view === "absences" && <AbsenceWorkspace authenticated={Boolean(user)} onChangeView={navigate} onNotice={setToast} />}
        {view === "backups" && <BackupWorkspace authenticated={Boolean(user)} onNotice={setToast} onExported={(ts) => setLastBackupAt(ts)} />}
        {view === "users" && isAdmin && <UsersWorkspace authenticated={Boolean(user)} onNotice={setToast} />}
        {view === "reports" && <ReportsWorkspace authenticated={Boolean(user)} onNotice={setToast} onChangeView={navigate} />}
        <footer className="page-footer"><span>Pars Soğutma <span className="footer-dot">•</span> Personel & Maaş</span><span>{loading ? "Kayıtlar yükleniyor…" : lastSync && !loadError ? <><span className="sync-dot" /> Güncellendi {new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }).format(lastSync)}</> : "Maaş, mesai, izin ve yedekleme"}</span></footer>
      </main>
    </div>

    {pwOpen && <Modal title="Şifremi değiştir" eyebrow={user?.displayName || "HESAP GÜVENLİĞİ"} busy={pwSaving} onClose={() => { if (!pwSaving) setPwOpen(false); }}><form onSubmit={submitOwnPassword}><div className="modal-body"><p className="form-intro">Kendi hesabınızın şifresini güncelleyin. Mevcut oturumunuz açık kalır, diğer cihazlardaki eski oturumlarınız kapatılır.</p><div className="form-grid"><label className="form-field full">Mevcut şifre <span className="required">*</span><input type="password" autoFocus required autoComplete="current-password" maxLength={256} value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} /></label><label className="form-field">Yeni şifre <span className="required">*</span><input type="password" required minLength={8} maxLength={256} autoComplete="new-password" placeholder="En az 8 karakter" value={pwNew} onChange={(e) => setPwNew(e.target.value)} /></label><label className="form-field">Yeni şifre tekrar <span className="required">*</span><input type="password" required minLength={8} maxLength={256} autoComplete="new-password" value={pwRepeat} onChange={(e) => setPwRepeat(e.target.value)} /></label></div>{pwError && <p className="form-error" role="alert"><CircleAlert size={16} />{pwError}</p>}</div><div className="modal-footer"><button type="button" className="btn secondary" disabled={pwSaving} onClick={() => setPwOpen(false)}>Vazgeç</button><button type="submit" className="btn primary" disabled={pwSaving || !pwCurrent || pwNew.length < 8 || !pwRepeat}>{pwSaving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}{pwSaving ? "Kaydediliyor…" : "Şifreyi güncelle"}</button></div></form></Modal>}

    {commandOpen && <Modal title="Sayfa veya personel ara" eyebrow="HIZLI ERİŞİM" onClose={() => setCommandOpen(false)}><div className="command-body"><label className="command-search"><Search size={20}/><input autoFocus aria-label="Sayfa veya personel ara" placeholder="Bir sayfa, isim veya bölüm yazın…" value={commandQuery} onChange={event => setCommandQuery(event.target.value)}/><kbd>Esc</kbd></label><div className="command-results">{commandPages.length > 0 && <><p className="command-group-title">SAYFALAR</p>{commandPages.map(({key,label,icon:Icon}) => <button key={key} className="command-result" onClick={() => navigate(key)}><span className="command-result-icon"><Icon size={18}/></span><strong>{label}</strong><ChevronRight size={15}/></button>)}</>}{commandPeople.length > 0 && <><p className="command-group-title">PERSONELLER</p>{commandPeople.map(employee => <button key={employee.id} className="command-result" onClick={() => { setCommandOpen(false); navigate('employees'); void openDetail(employee); }}><span className="avatar">{initials(employee.fullName)}</span><span><strong>{employee.fullName}</strong><small>{employee.department || 'Bölüm belirtilmedi'}</small></span><ChevronRight size={15}/></button>)}</>}{!commandPages.length && !commandPeople.length && <div className="command-empty"><Search size={25}/><strong>Eşleşen kayıt bulunamadı</strong><p>Başka bir isim, bölüm veya sayfa adı deneyin.</p></div>}</div><div className="command-footer"><ShieldCheck size={13}/> Yalnızca bu çalışma alanındaki kayıtlar aranır.</div></div></Modal>}

    {form && <Modal title={form.version ? "Personeli düzenle" : "Yeni personel"} eyebrow="PERSONEL KAYDI" onClose={() => { if (!saving) setForm(null); }} busy={saving} wide><form onSubmit={saveEmployee}><div className="modal-body"><p className="form-intro">Personel bilgilerini, maaşını ve kişiye özel mesai katsayısını tanımlayın. Bilinmeyen ücretleri daha sonra tamamlayabilirsiniz.</p><div className="form-grid"><label className="form-field full">Ad soyad <span className="required">*</span><input autoFocus required minLength={2} maxLength={120} value={form.fullName} autoComplete="off" placeholder="Personelin adı ve soyadı" onChange={(event) => setForm({ ...form, fullName: event.target.value })} /></label><label className="form-field">Bölüm<input list="department-options" maxLength={80} value={form.department} placeholder="Örn. Üretim" onChange={(event) => setForm({ ...form, department: event.target.value })} /><datalist id="department-options">{[...new Set(["Üretim", "Montaj", "Saha", "Ofis", "Satış", ...departments])].map((department) => <option value={department} key={department} />)}</datalist></label><label className="form-field">İşe giriş tarihi <span className="required">*</span><input type="date" required value={form.hireDate} onChange={(event) => setForm({ ...form, hireDate: event.target.value })} /></label><label className="form-field">Telefon <span className="optional">İsteğe bağlı</span><input type="tel" maxLength={40} value={form.phone} placeholder="Örn. 0532 000 00 00" onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label><label className="form-field">IBAN <span className="optional">İsteğe bağlı</span><input maxLength={34} value={form.iban} placeholder="TR00 0000 0000 0000 0000 0000 00" autoComplete="off" style={{ fontFamily: "var(--font-code)" }} onChange={(event) => setForm({ ...form, iban: formatIbanInput(event.target.value) })} /></label></div><div className="form-section-heading"><Wallet size={17} /><h3>Ücret tanımları</h3><span>{monthLabel()} itibarıyla</span></div><div className="form-grid"><label className="form-field full">Aylık net maaş<div className="money-input"><input inputMode="decimal" autoComplete="off" maxLength={20} value={form.monthlyNet} placeholder="Örn. 35.000" onChange={(event) => setForm({ ...form, monthlyNet: formatMoneyInput(event.target.value) })} /><span>TL / ay</span></div><small>Henüz belli değilse boş bırakabilirsiniz.</small></label><OvertimeRateFields value={form} monthlyNet={form.monthlyNet} allowFixed={Boolean(form.version && employees.find(e => e.id === form.id)?.internalRateMode === "fixed")} onChange={fields => setForm({ ...form, ...fields })}/></div><div className="fixed-rate"><span className="fixed-rate-icon"><MapPin size={18} /></span><div><strong>Saha mesaisi</strong><small>Her günün tutarı ayrı saha mesaisi kaydında girilir.</small></div><strong>Manuel</strong></div><label className="form-field notes-field">Not <span className="optional">İsteğe bağlı</span><textarea maxLength={2000} rows={2} value={form.notes} placeholder="Personelle ilgili kısa bir not…" onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label><label className="active-checkbox"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} /><span><strong>Aktif personel</strong><small>Pasife alınan personelin kayıtları ve ücret geçmişi korunur.</small></span></label>{formError && <p className="form-error" role="alert"><CircleAlert size={16} />{formError}</p>}{!user && <p className="form-auth-note"><ShieldCheck size={15} />Kaydetmek için <a href={signInUrl} target="_top">giriş yapın</a>.</p>}</div><div className="modal-footer"><button type="button" className="btn secondary" disabled={saving} onClick={() => setForm(null)}>Vazgeç</button><button type="submit" className="btn primary" disabled={saving || !user}>{saving ? <LoaderCircle size={17} className="spin" /> : <Check size={17} />}{saving ? "Kaydediliyor…" : form.version ? "Değişiklikleri kaydet" : "Personeli kaydet"}</button></div></form></Modal>}

    {detail && <Modal title={detail.fullName} eyebrow="PERSONEL DETAYI" onClose={() => setDetail(null)} wide><div className="modal-body"><div className="detail-intro"><span className="avatar detail-avatar">{initials(detail.fullName)}</span><div><strong>{detail.department || "Bölüm belirtilmedi"}</strong><p>{displayDate(detail.hireDate)} tarihinde işe başladı</p></div><span className={`status-tag ${detail.active ? "active" : "inactive"}`}><span />{detail.active ? "Aktif" : "Pasif"}</span></div><div className="detail-rates"><div><span>Aylık net maaş</span><strong>{money(detail.monthlyNetKurus)}</strong></div><div><span>Şirket içi / saat</span><strong>{money(detail.internalRateKurus)}</strong><small>{rateDescription(detail)}</small></div><div><span>Saha mesaisi</span><strong>Kayda göre</strong><small>Her günün tutarı elle girilir.</small></div></div>{detail.notes && <div className="detail-note"><span>PERSONEL NOTU</span><p>{detail.notes}</p></div>}{(detail.phone || detail.iban) && <div className="detail-note" style={{ display: "grid", gap: 10 }}><span>İLETİŞİM VE BANKA BİLGİLERİ</span>{detail.phone && <div style={{ display: "flex", alignItems: "center", gap: 8 }}><Phone size={15} /><strong>{detail.phone}</strong></div>}{detail.iban && <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}><span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontFamily: "var(--font-code)", fontSize: 13 }}><Landmark size={15} /><strong>{formatIbanInput(detail.iban)}</strong></span><button type="button" className="btn secondary" style={{ minHeight: 32, padding: "5px 11px", fontSize: 12 }} onClick={() => void copyIban(detail.iban, detail.fullName)}><Copy size={13} /> IBAN kopyala</button></div>}</div>}<button className="btn secondary account-open-button" onClick={() => openAccount(detail)}><Wallet size={16}/> Tüm ayların hesap özeti <ArrowUpRight size={14}/></button><button className="text-btn fill-from-card" onClick={() => { const url = new URL(window.location.href); url.searchParams.set("person", detail.id); url.searchParams.set("month", currentMonth()); window.history.replaceState({}, "", url); setDetail(null); navigate("payments"); }}>Avans ve ödeme kayıtlarını gör <ArrowUpRight size={14} /></button><div className="history-heading"><History size={18} /><h3>Ücret tanımı geçmişi</h3></div>{historyLoading ? <LoadingState /> : historyError ? <div className="error-banner" role="alert"><span>{historyError}</span><button className="text-btn" onClick={() => void openDetail(detail)}>Tekrar dene</button></div> : <div className="history-list">{history.map((entry, index) => <div className="history-item" key={entry.sequence}><span className="history-marker">{index === 0 ? <Check size={12} /> : null}</span><div className="history-content"><div><strong>{new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric" }).format(new Date(`${entry.effectiveMonth}-15T12:00:00Z`))} itibarıyla</strong>{index === 0 && <span className="current-tag">Güncel</span>}</div><p>Net maaş: {money(entry.monthlyNetKurus)} <span>·</span> Şirket içi: {money(entry.internalRateKurus)} / saat · {rateDescription(entry)}</p><small>{displayDate(entry.createdAt)} kaydedildi</small></div></div>)}</div>}<p className="history-note">Ücret değişiklikleri içinde bulunulan aydan itibaren geçerlidir. Önceki tanımlar saklanır.</p></div><div className="modal-footer"><button type="button" className="btn secondary void-btn" style={{ marginRight: "auto" }} disabled={!user} onClick={() => { setDeleteError(""); setDeleteTarget(detail); }}><Trash2 size={15} /> Personeli sil</button><button className="btn secondary" onClick={() => setDetail(null)}>Kapat</button><button className="btn primary" onClick={() => openEdit(detail)}><Pencil size={16} /> Bilgileri düzenle</button></div></Modal>}

    {deleteTarget && <Modal title="Personeli kalıcı olarak sil" eyebrow={deleteTarget.fullName} busy={deleting} onClose={() => { if (!deleting) setDeleteTarget(null); }}><div className="modal-body"><p className="form-intro"><strong>{deleteTarget.fullName}</strong> kaydı kalıcı olarak silinecek. Bu işlem yalnızca hiçbir maaş dönemi, mesai, izin veya ödeme kaydı olmayan personellerde yapılabilir.</p>{deleteError && <p className="form-error" role="alert"><CircleAlert size={16} />{deleteError}</p>}</div><div className="modal-footer"><button type="button" className="btn secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Vazgeç</button><button type="button" className="btn danger" disabled={deleting || !user} onClick={() => void confirmDeleteEmployee()}>{deleting ? <LoaderCircle size={16} className="spin" /> : <Trash2 size={15} />}{deleting ? "Siliniyor…" : "Kalıcı olarak sil"}</button></div></Modal>}

    {accountEmployee && <EmployeeAccountDialog key={accountEmployee.id} employee={accountEmployee} onClose={() => setAccountEmployee(null)} onNavigate={(next, month) => { const url = new URL(window.location.href); url.searchParams.set("month", month); url.searchParams.set("person", accountEmployee.id); window.history.replaceState({}, "", url); setAccountEmployee(null); navigate(next); }}/>}

    {toast && <div className="toast" role="status"><CircleCheck size={20} /><span>{toast}</span><button aria-label="Bildirimi kapat" onClick={() => setToast("")}><X size={16} /></button></div>}
  </div>;
}

function LoadingState() { return <div className="loading-state" role="status"><LoaderCircle size={22} className="spin" /><span>Kayıtlar yükleniyor…</span></div>; }

function Stat({ label, value, suffix, icon, note, accent, warning, onClick }: { label: string; value: string; suffix?: string; icon: ReactNode; note: string; accent?: boolean; warning?: boolean; onClick?: () => void }) {
  const content = <><div className="stat-top"><span>{label}</span><span className="stat-icon">{icon}</span></div><div className="stat-value">{value}<small>{suffix}</small></div><p className="stat-note">{warning && <span className="warning-dot" />}{note}</p></>;
  return onClick ? <button className={`stat-card ${warning ? "warning" : ""}`} onClick={onClick}>{content}</button> : <div className={`stat-card ${accent ? "accent" : ""}`}>{content}</div>;
}

function RulesView({ employees, onAdd }: { employees: Employee[]; onAdd: () => void }) {
  const [personId, setPersonId] = useState("manual");
  const [rate, setRate] = useState("");
  const [fieldRate, setFieldRate] = useState("");
  const [hours, setHours] = useState("0");
  const [days, setDays] = useState("0");
  const person = employees.find(employee => employee.id === personId);
  let result: ReturnType<typeof calculateOvertime> | null = null, error = "";
  try {
    const minutes = parseHoursToMinutes(hours);
    const basic = calculateOvertime(minutes, days.trim() ? Number(days) : 0, person?.internalRateMode === "multiplier" ? null : person ? person.internalRateKurus : parseMoneyKurus(rate), parseMoneyKurus(fieldRate));
    if (person?.internalRateMode === "multiplier") {
      const internalKurus = internalOvertimeKurus(person, minutes);
      result = { ...basic, internalKurus, totalKurus: internalKurus === null || basic.fieldKurus === null ? null : internalKurus + basic.fieldKurus };
    } else result = basic;
  } catch (caught) { error = caught instanceof Error ? caught.message : "Girişleri kontrol edin."; }
  const price = (value: number | null | undefined) => value === null ? "Ücret eksik" : money(value ?? 0);
  return <>
    <div className="rules-grid">
      <section className="rule-card"><span className="rule-symbol"><Clock3 size={25}/></span><span className="rule-chip">SAATLİK</span><h2>Şirket içi mesai</h2><p>Personelin aylık net maaşı esas çalışma saatine bölünür; girilen mesai katsayısıyla çarpılır.</p><div className="rule-formula">Saatlik maaş <span>×</span> Mesai katsayısı</div><ul><li><Check size={15}/>Her personel için ayrı katsayı tanımlanabilir.</li><li><Check size={15}/>Saatlik maaş otomatik hesaplanır.</li><li><Check size={15}/>Eksik ücretle toplam hesaplanmaz.</li></ul></section>
      <section className="rule-card field-rule"><span className="rule-symbol"><MapPin size={25}/></span><span className="rule-chip">GÜNLÜK · MANUEL</span><h2>Saha mesaisi</h2><p>Her saha mesaisi kaydında, o günün ücretini elle girin. Aynı personelin farklı günlerdeki ücretleri farklı olabilir.</p><div className="rule-formula field-formula">Günlük tutar <span>→</span> İlgili saha kaydı</div><ul><li><Check size={15}/>Saat sayısı saha ücretini değiştirmez.</li><li><Check size={15}/>Tutar yalnızca seçilen kişi ve tarih için geçerlidir.</li><li><Check size={15}/>Aylık saha toplamı geçerli kayıtların tutarlarıdır.</li></ul></section>
    </div>
    <section className="panel calculator-panel"><div className="panel-header"><div className="calculator-heading"><Calculator size={19}/><div><h2>Örnek mesai hesabı</h2><p>Bu alan mesai veya ödeme kaydı oluşturmaz.</p></div></div><span className="preview-pill">Ön izleme</span></div>
      <div className="calculator-body"><div className="calculator-inputs">
        <label className="form-field full">Personel / hesaplama<select value={personId} onChange={event => setPersonId(event.target.value)}><option value="manual">Ücretleri elle gir</option>{employees.filter(employee => employee.active).map(employee => <option value={employee.id} key={employee.id}>{employee.fullName}</option>)}</select></label>
        <label className="form-field">Şirket içi saat ücreti<div className="money-input"><input inputMode="decimal" aria-label="Hesaplama saat ücreti" value={person ? inputMoney(person.internalRateKurus) : rate} readOnly={Boolean(person)} onChange={event => setRate(event.target.value)} placeholder="Örn. 150"/><span>TL / saat</span></div></label>
        <FieldDayAmountInput value={fieldRate} onChange={setFieldRate} required={false} label="Örnek günlük saha tutarı" description="Aşağıdaki örnek gün sayısıyla çarpılır; gerçek kayıtlarda her günün tutarı ayrı girilir."/>
        <div className="calc-quantities"><label className="form-field">Şirket içi mesai<input inputMode="decimal" aria-label="Şirket içi mesai saati" value={hours} onChange={event => setHours(event.target.value)}/><small>Saat · örn. 2,5</small></label><label className="form-field">Saha mesaisi<input inputMode="numeric" aria-label="Saha mesai günü" value={days} onChange={event => setDays(event.target.value)}/><small>Gün · tam sayı</small></label></div>
        {!employees.length && <button className="text-btn calculator-add" onClick={onAdd}><UserPlus size={15}/> Personel ekle</button>}
      </div><div className="calculation-result" aria-live="polite"><p className="eyebrow">MESAİ HESABI</p>{error ? <p className="form-error" role="alert">{error}</p> : <><div className="calc-line"><span>Şirket içi mesai</span><strong>{price(result?.internalKurus)}</strong></div><div className="calc-line"><span>Saha mesaisi</span><strong>{price(result?.fieldKurus)}</strong></div><div className="calc-total"><span>Mesai toplamı</span><strong>{result?.totalKurus === null ? "Hesaplanamıyor" : money(result?.totalKurus ?? 0)}</strong></div><p className="calc-explainer">{result?.totalKurus === null ? "Hesap için gerekli saat ücretini veya günlük saha tutarını girin." : "Aylık net maaş bu örnek mesai hesabına dahil değildir."}</p></>}</div></div>
    </section>
  </>;
}
