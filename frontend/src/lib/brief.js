export function outlookTone(label = '') {
  const value = label.toLowerCase()
  if (value.includes('favour')) return 'favourable'
  if (value.includes('comp')) return 'competitive'
  return 'hard'
}

export function confidenceTone(label = '') {
  const value = label.toLowerCase()
  if (value === 'high') return 'high'
  if (value === 'medium') return 'medium'
  return 'low'
}

export function confidenceLevel(label = '') {
  const value = label.toLowerCase()
  if (value === 'high') return 3
  if (value === 'medium') return 2
  return 1
}

export function extractPercentages(brief) {
  const text = [brief?.summary, ...(brief?.insights || []).map((insight) => insight.text)]
    .filter(Boolean)
    .join(' ')

  const freshness = text.match(/(\d+(?:\.\d+)?)%[^.]{0,48}?last 7 days/i)
  const pay =
    text.match(/(\d+(?:\.\d+)?)% of postings disclos/i) ||
    text.match(/pay disclosure stands at (\d+(?:\.\d+)?)%/i)

  return {
    freshness: freshness ? Number(freshness[1]) : null,
    payDisclosure: pay ? Number(pay[1]) : null,
  }
}

export function briefToMarkdown(brief) {
  if (!brief) return ''

  const lines = [
    `# Talent Market Brief: ${brief.recommendations?.job_title || 'not stated'}`,
    '',
    '## Summary',
    brief.summary || 'not stated',
    '',
    '## Key Insights',
  ]

  for (const insight of brief.insights || []) {
    lines.push(`- **[${insight.confidence} | n=${insight.n_postings}]** ${insight.text}`)
  }

  lines.push(
    '',
    '## Recommendations',
    `- **Job Title:** ${brief.recommendations?.job_title || 'not stated'}`,
    `- **Salary Band:** ${brief.recommendations?.salary_band || 'not stated'}`,
    `- **Top Skills:** ${
      (brief.recommendations?.top_skills || []).join(', ') || 'not stated'
    }`,
    '',
    '## Hiring Outlook',
    `- **Label:** ${brief.outlook?.label || 'not stated'}`,
    `- **Reason:** ${brief.outlook?.reason || 'not stated'}`,
    '',
    '## Run Notes',
    `- **Postings Analysed:** ${brief.run_notes?.postings_analysed ?? 0}`,
    `- **Questions Asked:** ${(brief.run_notes?.questions_asked || []).join(' | ') || 'none'}`,
    `- **Answers:** ${(brief.run_notes?.answers || []).join(' | ') || 'none'}`,
    `- **Assumptions:** ${(brief.run_notes?.assumptions || []).join(' | ') || 'none'}`,
    `- **API Failures:** ${(brief.run_notes?.api_failures || []).join(' | ') || 'none'}`,
    '',
    '## Sample Postings',
  )

  if (!(brief.sample_postings || []).length) {
    lines.push('- None available.')
  } else {
    brief.sample_postings.forEach((card, index) => {
      const days =
        card.posted_days_ago !== null && card.posted_days_ago !== undefined
          ? `${card.posted_days_ago}d ago`
          : 'date not stated'
      const salary = card.salary ? ` | Salary: ${card.salary}` : ''
      lines.push(
        `${index + 1}. **${card.title}** — ${card.company} (${card.location}, ${days}${salary})`,
        `   - Tech: ${(card.tech_required || []).join(', ') || 'not stated'}`,
        `   - Why apply: ${card.why_apply || 'not stated'}`,
        `   - URL: ${card.url || 'not stated'}`,
      )
    })
  }

  return `${lines.join('\n')}\n`
}

export function downloadText(filename, text, type = 'text/plain') {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadBriefJson(brief) {
  downloadText('brief.json', JSON.stringify(brief, null, 2), 'application/json')
}

export function downloadBriefMarkdown(brief) {
  downloadText('brief.md', briefToMarkdown(brief), 'text/markdown')
}

export async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  document.execCommand('copy')
  textarea.remove()
}
