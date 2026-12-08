import {redirect} from "next/navigation";
import {safeLoginNext} from "@/lib/auth";
import {createClient} from "@/lib/supabase/server";
import {LoginForm} from "./login-form";

export default async function LoginPage({searchParams}:{searchParams:Promise<{message?:string;next?:string}>}){
  const {message,next}=await searchParams;
  const safeNext=safeLoginNext(next);
  if(!message){
    const supabase=await createClient();
    const {data}=await supabase.auth.getClaims();
    if(data?.claims?.sub) redirect(safeNext);
  }
  return <main className="auth-page">
    <section className="auth-card">
      <div className="auth-brand"><img src="/images/reviver-gold.svg" alt="Igreja Reviver"/><div><p className="eyebrow">REVIVER DIGITAL</p><h1>Uma conta. Toda a Reviver.</h1></div></div>
      <p className="muted">Academy, Ministério de Louvor e áreas internas num único acesso.</p>
      {message&&<p className="notice" style={{marginTop:16}}>{message}</p>}
      <LoginForm next={safeNext}/>
      <p className="muted small" style={{marginTop:20}}>O acesso público é separado das permissões internas dos ministérios. Papéis de Admin, Mídia e Louvor são atribuídos por responsáveis autorizados.</p>
    </section>
  </main>
}
