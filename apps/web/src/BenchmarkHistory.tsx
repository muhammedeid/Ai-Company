import type {Translate} from './dashboard/Projects'

export type Observation={
  probe:'classify'|'retry'|'implementation'
  model:string
  passed:number
  total:number
  ms:number
  run:string|null
}

export function BenchmarkHistory({rows,t}:{rows:Observation[];t:Translate}){
  if(!rows.length)return null
  const labels={
    classify:t('تصنيف أخطاء CI','CI error classification'),
    retry:t('شروط إعادة المحاولة','Retry conditions'),
    implementation:t('برمجة مُصنّف سجلات .NET','.NET log classifier implementation')
  }
  return <details className="benchmark-history" data-testid="benchmark-history">
    <summary>{t('نتائج الاختبارات السابقة','Benchmark history')} · {rows.length} {t('ردود','responses')}</summary>
    <p>{t('كل صف يمثل ردًا واحدًا على بيانات تجريبية. الأرقام توضح الحالات الناجحة وزمن الرد على جهاز الاختبار. لا تقيس الكوتة أو الأداء المتوقع.',
      'Each row represents one synthetic response. Scores count passing cases. Times were measured on the test host. These samples do not predict latency or quota.')}</p>
    <div className="provider-list">
      {Object.entries(labels).map(([id,label])=>{
        const group=rows.filter(row=>row.probe===id)
        if(!group.length)return null
        return <section className="provider-item" key={id}>
          <h3>{label}</h3>
          {group.map(row=><div className="benchmark-row" key={row.model}>
            <bdi dir="ltr">{row.model}</bdi>
            <div className="provider-heading">
              <strong dir="ltr">{row.passed}/{row.total}</strong>
              <span dir="ltr">{(row.ms/1000).toFixed(3)} s</span>
            </div>
            {row.run&&<a href={'https://github.com/muhammedeid/Ai-Company/actions/runs/'+row.run}
              target="_blank" rel="noreferrer">GitHub #{row.run}</a>}
          </div>)}
          <small>{id==='implementation'?t('تحقق GitHub من النتائج. للعرض فقط.','GitHub graded the submissions. Display only.'):
            t('قياس محلي. يؤثر فقط عند تفعيل مقارنة CI.','Local measurement. Used only with CI comparison enabled.')}</small>
        </section>
      })}
    </div>
  </details>
}
