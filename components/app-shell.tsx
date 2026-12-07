import Link from "next/link";
import {CalendarDays,UsersRound,Music2,ArrowLeftRight,LayoutDashboard,CalendarPlus,MessageSquare,Repeat2,ChartNoAxesColumn,Settings2,GraduationCap,ShieldCheck,House,UserRound,BookOpen} from "lucide-react";
import type { ReactNode } from "react";
import { WorshipThemeToggle } from "@/components/worship-theme-toggle";

type Props = { title:string; eyebrow?:string; active?:string; email?:string; variant?:"default"|"worship-member"|"worship-leader"; children:ReactNode };

const nav=[
  ["Dashboard","/dashboard"],
  ["Formação","/academy"],
  ["Vocal Gym","/vocal-gym"],
  ["Conquistas","/achievements"],
  ["Louvor","/worship"],
  ["Conteúdo","/media"],
  ["Perfil","/profile"],
  ["Admin","/admin"],
];

const worshipMemberNav=[
  ["Meu Louvor","/worship"],
  ["Trocas","/worship/substitutions"],
  ["Músicas","/worship/repertoire"],
];

const worshipLeaderNav=[
  ["Gestão do Louvor","/worship"],
  ["Nova escala","/worship/schedules/new"],
  ["Equipa e grupos","/worship/team"],
  ["Repertório","/worship/repertoire"],
  ["Trocas","/worship/substitutions"],
];

const worshipIcons:Record<string,typeof CalendarDays>={"/worship":CalendarDays,"/worship/schedules/new":CalendarPlus,"/worship/team":UsersRound,"/worship/repertoire":Music2,"/worship/substitutions":ArrowLeftRight,"/worship/share":MessageSquare,"/worship/rotacao":Repeat2,"/worship/reports":ChartNoAxesColumn,"/worship/band-rotation":Settings2};

export function AppShell({title,eyebrow="REVIVER PLATFORM",active,email,variant="default",children}:Props){
  const visibleNav=variant==="worship-member"?worshipMemberNav:variant==="worship-leader"?worshipLeaderNav:nav;
  const isWorship=variant!=="default";
  const navEntries=isWorship?(variant==="worship-leader"?[
    ["Escalas","/worship"],["Nova escala","/worship/schedules/new"],["Equipa e grupos","/worship/team"],["Repertório","/worship/repertoire"],["Trocas","/worship/substitutions"],["Comunicação","/worship/share"],["Rotação","/worship/rotacao"],["Relatórios","/worship/reports"]
  ]:[["Minhas escalas","/worship"],["Repertório","/worship/repertoire"],["Pedir troca","/worship/substitutions"]]):visibleNav;
  return <div className={isWorship?"app-shell worship-shell":"app-shell"}>
    <aside className="sidebar">
      <div><div className="worship-brand"><div className="brand-mark">R</div><div><p className="eyebrow">{isWorship?"IGREJA REVIVER":eyebrow}</p><h2 className="sidebar-title">Reviver</h2></div></div>
        {isWorship&&<p className="worship-nav-caption">{variant==="worship-leader"?"ORGANIZAÇÃO":"MINHA PARTICIPAÇÃO"}</p>}
        <nav className="sidebar-nav">{navEntries.map(([label,href])=>{const Icon=worshipIcons[href]??LayoutDashboard;return <Link className={(active===href||(href==="/worship"&&active?.startsWith("/worship/")&&variant==="default"))?"nav-item active":"nav-item"} href={href} key={href}>{isWorship&&<Icon size={18} strokeWidth={1.8} aria-hidden="true"/>}<span>{label}</span></Link>})}</nav>
      </div>
      <div className="sidebar-footer">{isWorship&&<Link className="worship-back-link" href="/dashboard"><House size={16}/> Início do portal</Link>}{email&&<span className="muted small">{email}</span>}<form action="/auth/logout" method="post"><button className="text-button">Sair</button></form></div>
    </aside>
    <main className="app-main"><a className="skip-link" href="#page-content">Saltar para o conteúdo</a><header className="page-header"><div><p className="eyebrow">{isWorship?"MINISTÉRIO DE LOUVOR":eyebrow}</p><h1>{title}</h1></div>{active?.startsWith("/worship")&&<WorshipThemeToggle/>}</header><div id="page-content">{children}</div></main>
  </div>
}
