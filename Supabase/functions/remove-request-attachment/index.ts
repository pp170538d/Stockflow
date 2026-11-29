import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) return json({ error: 'Unauthorized' }, 401)

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } })
  const adminClient = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData.user) return json({ error: 'Unauthorized' }, 401)

  let attachmentId: string
  try {
    const body = await req.json()
    attachmentId = body?.attachmentId
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }
  if (!attachmentId) return json({ error: 'attachmentId is required' }, 400)

  const prepared = await userClient.rpc('prepare_request_attachment_deletion', { p_attachment_id: attachmentId })
  if (prepared.error) return json({ error: prepared.error.message, code: prepared.error.code }, 400)

  const path = prepared.data.storage_path as string
  const removed = await adminClient.storage.from('request-attachments').remove([path])
  if (removed.error) {
    await userClient.rpc('cancel_request_attachment_deletion', { p_attachment_id: attachmentId })
    return json({ error: removed.error.message, code: 'STORAGE_DELETE_FAILED' }, 500)
  }

  const finalized = await userClient.rpc('finalize_request_attachment_deletion', { p_attachment_id: attachmentId })
  if (finalized.error) return json({ error: finalized.error.message, code: finalized.error.code, storageDeleted: true }, 500)

  return json({ success: true, attachmentId, requestId: finalized.data.request_id })
})
