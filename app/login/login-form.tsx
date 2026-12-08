"use client";

import {useState} from "react";
import {rememberSessionDays} from "@/lib/supabase/session-cookies";
import {login,requestPasswordReset,resendConfirmation,signup} from "./actions";

export function LoginForm({next}:{next:string}){
  const [creating,setCreating]=useState(false);
  return <form className="form-grid" style={{marginTop:22}} action={creating?signup:login}>
    <input type="hidden" name="next" value={next}/>
    <div className="field">
      <label htmlFor="login-email">Email</label>
      <input id="login-email" name="email" type="email" required autoComplete="email"/>
    </div>
    <div className="field">
      <label htmlFor="login-password">Palavra-passe</label>
      <input id="login-password" name="password" type="password" minLength={8} required autoComplete={creating?"new-password":"current-password"}/>
    </div>
    {creating&&<div className="field">
      <label htmlFor="confirm-password">Confirmar palavra-passe</label>
      <input id="confirm-password" name="confirm_password" type="password" minLength={8} required autoComplete="new-password"/>
    </div>}
    {!creating&&<label className="auth-remember">
      <input type="checkbox" name="remember" value="1"/>
      <span>Manter sessão iniciada neste navegador <small className="muted">({rememberSessionDays} dias)</small></span>
    </label>}
    <div className="button-row">
      <button className="button primary" type="submit">{creating?"Criar a minha conta":"Entrar"}</button>
      <button className="button" type="button" onClick={()=>setCreating(!creating)}>{creating?"Já tenho conta":"Criar conta"}</button>
    </div>
    {!creating&&<div className="auth-secondary">
      <button className="text-button" type="submit" formAction={resendConfirmation} formNoValidate>Reenviar confirmação</button>
      <button className="text-button" type="submit" formAction={requestPasswordReset} formNoValidate>Esqueci a palavra-passe</button>
    </div>}
  </form>;
}
