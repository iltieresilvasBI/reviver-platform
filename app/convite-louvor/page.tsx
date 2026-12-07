import Link from "next/link";
import type {Metadata} from "next";

export const metadata:Metadata={
  title:"Convite ao Ministério de Louvor | Igreja Reviver",
  description:"Acede ao Portal Reviver, confirma a tua conta e testa as escalas dos grupos A e B do Ministério de Louvor."
};

export default function ConviteLouvorPage(){
  const loginUrl="/login?next=%2Fworship%3Fview%3Dmine";
  return <main className="auth-page" style={{padding:"28px 14px"}}>
    <section className="auth-card" style={{maxWidth:680,width:"100%"}}>
      <div className="auth-brand" style={{alignItems:"center"}}>
        <img src="/images/reviver-gold.svg" alt="Igreja Reviver"/>
        <div><p className="eyebrow">MINISTÉRIO DE LOUVOR</p><h1>Bem-vindo à equipa Reviver.</h1></div>
      </div>
      <p className="muted" style={{fontSize:16,lineHeight:1.55,marginTop:14}}>
        Foste convidado a experimentar o nosso portal de escalas.
        O teu grupo e o acesso de integrante ou gestor já foram preparados com o email partilhado com a igreja.
      </p>
      <section className="card" style={{marginTop:22,padding:20}}>
        <h2 style={{fontSize:19,marginBottom:15}}>Como começar</h2>
        <ol style={{display:"grid",gap:12,paddingLeft:22,lineHeight:1.6}}>
          <li>Clica em <strong>Entrar ou criar conta</strong>.</li>
          <li>Se ainda não tens conta, seleciona <strong>Criar conta</strong> com o mesmo email fornecido à liderança.</li>
          <li>Confirma o email recebido e entra no Portal Reviver.</li>
          <li>Abre <strong>Meu Louvor</strong>. O teu grupo A ou B e as escalas de teste serão associados automaticamente.</li>
        </ol>
      </section>
      <div className="button-row" style={{marginTop:24}}>
        <Link className="button primary" href={loginUrl}>Entrar ou criar conta</Link>
        <Link className="button" href="/worship?view=mine">Já tenho acesso: Meu Louvor</Link>
      </div>
      <section style={{marginTop:26}}>
        <p className="eyebrow">ESCALAS DE DEMONSTRAÇÃO</p>
        <div className="grid grid-2" style={{marginTop:10}}>
          <article className="card" style={{padding:18}}><span className="pill gold">GRUPO A</span><h3 style={{margin:"12px 0 6px"}}>13 e 27 de dezembro</h3><p className="muted small">Domingos · 10h00</p></article>
          <article className="card" style={{padding:18}}><span className="pill gold">GRUPO B</span><h3 style={{margin:"12px 0 6px"}}>20 de dezembro e 3 de janeiro</h3><p className="muted small">Domingos · 10h00</p></article>
        </div>
        <p className="muted small" style={{marginTop:15}}>
          Estas escalas servem apenas para testar confirmações, navegação e trocas.
          Não representam ainda a organização oficial dos cultos.
          As funções musicais serão definidas posteriormente pela liderança.
        </p>
      </section>
      <p className="muted small" style={{marginTop:24}}>
        O acesso é pessoal. Não partilhes a tua palavra-passe com ninguém.
        Só os emails previamente autorizados terão acesso ao Ministério de Louvor.
      </p>
    </section>
  </main>;
}
