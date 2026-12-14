import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth";
import { shuffleQuizOptions } from "@/lib/academy-quiz-order";
import { submitQuiz } from "../actions";

const blockedEnglishVideoIds=new Set([
  "YCLyAmXtpfY",
  "nBQH1c20xbs",
  "N50kF0FE3hM",
]);

export default async function LessonPage({params,searchParams}:{params:Promise<{lesson:string}>,searchParams:Promise<{score?:string;passed?:string;xp?:string;quiz?:string}>}) {
  const {lesson:slug}=await params; const qs=await searchParams;
  const {supabase,userId,email}=await requireUser();
  const {data:lesson}=await supabase.from("academy_lessons").select("id,title,slug,summary,objectives,exercise,youtube_id,video_review_status,video_review_note,duration_minutes,xp_reward,pass_percentage,module_id").eq("slug",slug).eq("active",true).maybeSingle();
  if(!lesson) notFound();
  const [{data:questions},{data:progress}]=await Promise.all([
    supabase.from("quiz_questions").select("id,prompt,sort_order").eq("lesson_id",lesson.id).order("sort_order"),
    supabase.from("lesson_progress").select("status,best_score_percentage,first_completed_at").eq("user_id",userId).eq("lesson_id",lesson.id).maybeSingle()
  ]);
  const {data:options}=await supabase.rpc("get_quiz_options",{p_lesson_id:lesson.id});
  type QuizOption = { id: string; question_id: string; label: string };
  const optionsByQuestion = new Map<string, QuizOption[]>();
  for (const option of (options as QuizOption[] | null) ?? []) {
    const group = optionsByQuestion.get(option.question_id) ?? [];
    group.push(option);
    optionsByQuestion.set(option.question_id, group);
  }
  const questionsForAttempt = (questions ?? []).map(q => ({
    ...q, options: shuffleQuizOptions(optionsByQuestion.get(q.id) ?? []),
  }));
  const videoApproved=Boolean(
    lesson.youtube_id &&
    lesson.video_review_status==="verified" &&
    !blockedEnglishVideoIds.has(lesson.youtube_id)
  );
  const videoMessage=!lesson.youtube_id
    ?"Aula prática disponível em formato guiado. O vídeo é complementar e poderá ser adicionado depois."
    :lesson.video_review_status==="blocked"||blockedEnglishVideoIds.has(lesson.youtube_id)
      ?"Vídeo indisponível: foi bloqueado pela curadoria da Academy."
      :lesson.video_review_status==="pending"
        ?"Vídeo temporariamente oculto enquanto a curadoria valida idioma e origem."
        :"Vídeo temporariamente indisponível.";

  return <AppShell title={lesson.title} active="/academy" email={email}>
    {progress?.status==="completed"&&<div className="notice ok">Aula concluída oficialmente. Novas tentativas servem para revisão e não acrescentam XP.</div>}
    {qs.score&&<div className={qs.passed==="1"?"notice ok":"notice warn"} style={{marginTop:12}}>Resultado: {qs.score}% · {qs.passed==="1"?"Aprovado":"Ainda não atingiu a nota de aprovação"}{Number(qs.xp)>0?` · +${qs.xp} XP`:""}</div>}
    <div className="grid grid-2" style={{marginTop:18}}>
      <div>
        {videoApproved?<div className="video-wrap"><iframe src={`https://www.youtube-nocookie.com/embed/${lesson.youtube_id}`} title={lesson.title} allowFullScreen /></div>:<div className="empty">{videoMessage}</div>}
        <div className="card" style={{marginTop:16}}><p className="eyebrow">RESUMO</p><p>{lesson.summary}</p><p className="muted">{lesson.objectives}</p></div>
      </div>
      <div className="card">
        <p className="eyebrow">EXERCÍCIO</p><p style={{lineHeight:1.65}}>{lesson.exercise}</p>
        <p className="muted small">Executa o exercício de forma segura, sem forçar voz, postura, audição ou equipamento.</p>
        <hr style={{border:0,borderTop:"1px solid var(--border)",margin:"22px 0"}} />
        <p className="eyebrow">QUIZ · APROVAÇÃO {lesson.pass_percentage}%</p>
        {questionsForAttempt.length===0?<div className="empty">Quiz em preparação.</div>:<form action={submitQuiz} className="form-grid">
          <input type="hidden" name="lessonId" value={lesson.id}/><input type="hidden" name="lessonSlug" value={lesson.slug}/>
          {questionsForAttempt.map((q,i)=><div key={q.id}><strong>{i+1}. {q.prompt}</strong><div className="form-grid" style={{marginTop:10}}>
            {q.options.map((o)=><label className="quiz-option" key={o.id}><input required type="radio" name={`q_${q.id}`} value={o.id}/><span>{o.label}</span></label>)}
          </div></div>)}
          <button className="button primary" type="submit">Enviar respostas</button>
        </form>}
      </div>
    </div>
  </AppShell>
}
