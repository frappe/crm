<template>
  <LayoutHeader>
    <template #left-header>
      <Breadcrumbs
        :items="[{ label: __('拜访记录'), route: { name: 'VisitRecords' } }]"
      />
    </template>
    <template #right-header>
      <Button
        :label="__('通话日志')"
        variant="subtle"
        @click="router.push({ name: 'Call Logs' })"
      />
      <Button
        :label="__('刷新')"
        iconLeft="lucide-refresh-cw"
        variant="subtle"
        :loading="loading"
        @click="load()"
      />
      <Button
        :label="__('新增拜访')"
        iconLeft="lucide-plus"
        variant="solid"
        @click="openCreateModal"
      />
    </template>
  </LayoutHeader>

  <div class="flex h-full flex-col overflow-hidden">
    <div class="flex flex-wrap items-end gap-3 border-b px-5 py-4">
      <div class="flex flex-col gap-1">
        <label class="text-xs text-ink-gray-5">{{ __('内容关键字') }}</label>
        <input
          v-model="keyword"
          type="text"
          :placeholder="__('搜索沟通内容关键字')"
          class="h-8 w-60 rounded border border-outline-gray-2 bg-surface-white px-2 text-sm"
          @keyup.enter="applyFilters()"
        />
      </div>
      <div class="flex flex-col gap-1">
        <label class="text-xs text-ink-gray-5">{{ __('拜访类型') }}</label>
        <select
          v-model="kind"
          class="h-8 w-32 rounded border border-outline-gray-2 bg-surface-white px-2 text-sm"
          @change="applyFilters()"
        >
          <option value="">{{ __('全部类型') }}</option>
          <option v-for="k in kinds" :key="k" :value="k">{{ __(k) }}</option>
        </select>
      </div>
      <div class="flex flex-col gap-1">
        <label class="text-xs text-ink-gray-5">{{ __('开始日期') }}</label>
        <input
          v-model="fromDate"
          type="date"
          class="h-8 rounded border border-outline-gray-2 bg-surface-white px-2 text-sm"
          @change="applyFilters()"
        />
      </div>
      <div class="flex flex-col gap-1">
        <label class="text-xs text-ink-gray-5">{{ __('结束日期') }}</label>
        <input
          v-model="toDate"
          type="date"
          class="h-8 rounded border border-outline-gray-2 bg-surface-white px-2 text-sm"
          @change="applyFilters()"
        />
      </div>
      <Button :label="__('查询')" variant="solid" @click="applyFilters()" />
      <span
        v-if="organization"
        class="inline-flex h-8 items-center gap-1 rounded bg-surface-gray-2 px-2 text-xs text-ink-gray-7"
      >
        {{ __('客户') }}: {{ organization }}
      </span>
      <Button
        v-if="hasActiveFilters"
        :label="__('重置')"
        variant="subtle"
        @click="resetFilters()"
      />
      <span class="ml-auto text-sm text-ink-gray-5">
        {{
          hasMore
            ? __('已显示 {0} / 共 {1} 条', [entries.length, total])
            : __('共 {0} 条', [total])
        }}
      </span>
    </div>

    <div class="flex-1 overflow-y-auto px-5 py-4">
      <div
        v-if="!entries.length && !loading"
        class="py-16 text-center text-ink-gray-5"
      >
        {{ __('暂无拜访记录') }}
      </div>
      <div
        v-for="row in rowsWithLinks"
        :key="`${row.source || 'visit'}-${row.name}`"
        class="border-b border-outline-gray-1 py-3"
      >
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="rounded px-2 py-0.5 text-xs"
            :class="kindClass(row.kind)"
          >
            {{ __(row.kind) }}
          </span>
          <span class="text-sm text-ink-gray-9">{{ formatAt(row.at) }}</span>
          <router-link
            v-if="row._links.organization"
            :to="row._links.organization"
            class="text-sm text-ink-blue-6 hover:underline"
          >
            {{ row.organization_name }}
          </router-link>
          <span v-if="row.owner" class="text-sm text-ink-gray-5">
            · {{ row.owner }}
          </span>
          <template v-if="row.contact">
            <span class="text-sm text-ink-gray-5">·</span>
            <router-link
              v-if="row._links.contact"
              :to="row._links.contact"
              class="text-sm text-ink-blue-6 hover:underline"
            >
              {{ row.contact }}
            </router-link>
            <span v-else class="text-sm text-ink-gray-5">
              {{ row.contact }}
            </span>
          </template>
          <template v-if="row.deal">
            <span class="text-sm text-ink-gray-5">·</span>
            <router-link
              v-if="row._links.deal"
              :to="row._links.deal"
              class="text-sm text-ink-blue-6 hover:underline"
            >
              {{ __('商机') }} {{ row.deal }}
            </router-link>
            <span v-else class="text-sm text-ink-gray-5">
              {{ __('商机') }} {{ row.deal }}
            </span>
          </template>
        </div>
        <div
          v-if="row.detail"
          class="mt-1 whitespace-pre-wrap text-sm text-ink-gray-7"
        >
          {{ formatVisitDetail(row.detail) }}
        </div>
        <div
          v-if="row.next_follow_up_date"
          class="mt-1 text-xs text-ink-gray-5"
        >
          {{ __('下次跟进') }} {{ row.next_follow_up_date }}
          <span v-if="row.next_follow_up_note">
            · {{ row.next_follow_up_note }}
          </span>
        </div>
      </div>

      <div v-if="hasMore" class="flex justify-center py-4">
        <Button
          :label="__('加载更多')"
          variant="subtle"
          :loading="loadingMore"
          @click="loadMore()"
        />
      </div>
    </div>
  </div>

  <Dialog
    v-model:open="showCreateModal"
    :title="__('新增拜访记录')"
    @close="closeCreateModal"
  >
    <template #default>
      <div class="flex flex-col gap-3">
        <div>
          <label class="mb-1.5 block text-sm text-ink-gray-5">
            {{ __('客户') }}
            <span class="text-ink-red-4">*</span>
          </label>
          <Link
            doctype="CRM Organization"
            :value="form.organization"
            :placeholder="__('搜索并选择客户')"
            @change="onOrganizationChange"
          />
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label class="mb-1.5 block text-sm text-ink-gray-5">
              {{ __('跟进方式') }}
              <span class="text-ink-red-4">*</span>
            </label>
            <select
              v-model="form.follow_up_type"
              class="h-8 w-full rounded border border-outline-gray-2 bg-surface-white px-2 text-sm"
            >
              <option v-for="t in FOLLOW_UP_TYPES" :key="t" :value="t">
                {{ __(t) }}
              </option>
            </select>
          </div>
          <div>
            <label class="mb-1.5 block text-sm text-ink-gray-5">
              {{ __('跟进时间') }}
            </label>
            <input
              v-model="form.occurred_at"
              type="datetime-local"
              class="h-8 w-full rounded border border-outline-gray-2 bg-surface-white px-2 text-sm"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label class="mb-1.5 block text-sm text-ink-gray-5">
              {{ __('联系人') }}
            </label>
            <select
              v-model="form.contact"
              :disabled="!form.organization || loadingOrgOptions"
              class="h-8 w-full rounded border border-outline-gray-2 bg-surface-white px-2 text-sm disabled:opacity-50"
            >
              <option value="">
                {{
                  !form.organization
                    ? __('请先选择客户')
                    : loadingOrgOptions
                      ? __('加载中...')
                      : __('不关联联系人')
                }}
              </option>
              <option
                v-for="contact in contactOptions"
                :key="contact.name"
                :value="contact.name"
              >
                {{ contactOptionLabel(contact) }}
              </option>
            </select>
          </div>
          <div>
            <label class="mb-1.5 block text-sm text-ink-gray-5">
              {{ __('关联商机') }}
            </label>
            <select
              v-model="form.deal"
              :disabled="!form.organization || loadingOrgOptions"
              class="h-8 w-full rounded border border-outline-gray-2 bg-surface-white px-2 text-sm disabled:opacity-50"
            >
              <option value="">
                {{
                  !form.organization
                    ? __('请先选择客户')
                    : loadingOrgOptions
                      ? __('加载中...')
                      : __('不关联商机')
                }}
              </option>
              <option
                v-for="deal in dealOptions"
                :key="deal.name"
                :value="deal.name"
              >
                {{ dealOptionLabel(deal) }}
              </option>
            </select>
          </div>
        </div>

        <div>
          <label class="mb-1.5 block text-sm text-ink-gray-5">
            {{ __('沟通内容') }}
            <span class="text-ink-red-4">*</span>
          </label>
          <textarea
            v-model="form.content"
            rows="4"
            :placeholder="__('记录本次拜访或沟通要点')"
            class="w-full rounded border border-outline-gray-2 bg-surface-white p-2 text-sm"
          />
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label class="mb-1.5 block text-sm text-ink-gray-5">
              {{ __('下次跟进日期') }}
            </label>
            <input
              v-model="form.next_follow_up_date"
              type="date"
              :min="todayDate"
              class="h-8 w-full rounded border border-outline-gray-2 bg-surface-white px-2 text-sm"
            />
          </div>
          <div>
            <label class="mb-1.5 block text-sm text-ink-gray-5">
              {{ __('下次跟进备注') }}
            </label>
            <input
              v-model="form.next_follow_up_note"
              type="text"
              :placeholder="__('例如：跟进报价反馈')"
              class="h-8 w-full rounded border border-outline-gray-2 bg-surface-white px-2 text-sm"
            />
          </div>
        </div>
      </div>
    </template>
    <template #actions>
      <div class="flex w-full items-center justify-between gap-2">
        <div class="min-w-0 flex-1">
          <ErrorMessage :message="formError" />
        </div>
        <div class="flex shrink-0 gap-2">
          <Button
            :label="__('取消')"
            :disabled="submitting"
            @click="closeCreateModal"
          />
          <Button
            :label="__('保存')"
            variant="solid"
            :loading="submitting"
            @click="submitCreate"
          />
        </div>
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Breadcrumbs,
  Button,
  Dialog,
  ErrorMessage,
  call,
  toast,
} from 'frappe-ui'
import LayoutHeader from '@/components/LayoutHeader.vue'
import Link from '@/components/Controls/Link.vue'
import {
  DEFAULT_VISIT_KINDS,
  DEFAULT_VISIT_PAGE_SIZE,
  FOLLOW_UP_TYPES,
  buildVisitQuery,
  buildVisitRowLinks,
  formatDateTimeForFrappe,
  formatVisitDetail,
  getLocalTodayDate,
  parseVisitQuery,
  shouldReloadVisitRecords,
} from '@/utils/visitRecords'

const route = useRoute()
const router = useRouter()

const initialFilters = parseVisitQuery(route.query)

const entries = ref([])
const total = ref(0)
const kinds = ref([...DEFAULT_VISIT_KINDS])
const keyword = ref(initialFilters.keyword)
const kind = ref(initialFilters.kind)
const fromDate = ref(initialFilters.fromDate)
const toDate = ref(initialFilters.toDate)
const organization = ref(initialFilters.organization)
const limit = ref(DEFAULT_VISIT_PAGE_SIZE)
const loading = ref(false)
const loadingMore = ref(false)

let loadSeq = 0

const hasMore = computed(() => entries.value.length < total.value)
const hasActiveFilters = computed(() =>
  Boolean(
    keyword.value.trim() ||
      kind.value ||
      fromDate.value ||
      toDate.value ||
      organization.value,
  ),
)

const rowsWithLinks = computed(() =>
  entries.value.map((row) => ({
    ...row,
    _links: buildVisitRowLinks(row),
  })),
)

function currentFilters() {
  return {
    keyword: keyword.value,
    kind: kind.value,
    fromDate: fromDate.value,
    toDate: toDate.value,
    organization: organization.value,
  }
}

function syncQueryToUrl() {
  const nextQuery = buildVisitQuery(currentFilters())
  const currentQuery = buildVisitQuery(parseVisitQuery(route.query))
  if (JSON.stringify(nextQuery) !== JSON.stringify(currentQuery)) {
    router.replace({ name: 'VisitRecords', query: nextQuery })
  }
}

async function load({ append = false } = {}) {
  const seq = ++loadSeq
  if (append) {
    loadingMore.value = true
  } else {
    loading.value = true
    loadingMore.value = false
  }

  try {
    const data = await call(
      'wekona_china.crm_customer360.api.list_visit_records',
      {
        organization: organization.value || '',
        kind: kind.value || '',
        from_date: fromDate.value || '',
        to_date: toDate.value || '',
        keyword: keyword.value.trim(),
        limit: limit.value,
      },
    )
    if (seq !== loadSeq) return
    entries.value = data?.entries || []
    total.value = data?.total || 0
    if (data?.kinds?.length) kinds.value = data.kinds
  } catch (error) {
    if (seq !== loadSeq) return
    if (append) {
      limit.value = Math.max(
        DEFAULT_VISIT_PAGE_SIZE,
        limit.value - DEFAULT_VISIT_PAGE_SIZE,
      )
    }
    toast.error(__('拜访记录加载失败：{0}', [extractErrorMessage(error)]))
  } finally {
    if (seq === loadSeq) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

function applyFilters() {
  limit.value = DEFAULT_VISIT_PAGE_SIZE
  syncQueryToUrl()
  load()
}

function resetFilters() {
  keyword.value = ''
  kind.value = ''
  fromDate.value = ''
  toDate.value = ''
  organization.value = ''
  applyFilters()
}

function loadMore() {
  if (loading.value || loadingMore.value || !hasMore.value) return
  limit.value += DEFAULT_VISIT_PAGE_SIZE
  load({ append: true })
}

watch(
  () => route.query,
  (query) => {
    if (!shouldReloadVisitRecords(query, currentFilters())) return
    const next = parseVisitQuery(query)
    keyword.value = next.keyword
    kind.value = next.kind
    fromDate.value = next.fromDate
    toDate.value = next.toDate
    organization.value = next.organization
    limit.value = DEFAULT_VISIT_PAGE_SIZE
    load()
  },
)

const showCreateModal = ref(false)
const submitting = ref(false)
const formError = ref('')
const loadingOrgOptions = ref(false)
const contactOptions = ref([])
const dealOptions = ref([])
const todayDate = computed(() => getLocalTodayDate())
let orgOptionsSeq = 0

const form = reactive({
  organization: '',
  follow_up_type: '拜访',
  occurred_at: '',
  contact: '',
  deal: '',
  content: '',
  next_follow_up_date: '',
  next_follow_up_note: '',
})

function resetCreateForm() {
  form.organization = organization.value || ''
  form.follow_up_type = '拜访'
  form.occurred_at = ''
  form.contact = ''
  form.deal = ''
  form.content = ''
  form.next_follow_up_date = ''
  form.next_follow_up_note = ''
  formError.value = ''
  contactOptions.value = []
  dealOptions.value = []
  loadingOrgOptions.value = false
  orgOptionsSeq++
}

function openCreateModal() {
  resetCreateForm()
  showCreateModal.value = true
  if (form.organization) {
    loadOrganizationOptions(form.organization)
  }
}

function closeCreateModal() {
  if (submitting.value) {
    showCreateModal.value = true
    return
  }
  showCreateModal.value = false
  resetCreateForm()
}

function onOrganizationChange(value) {
  const nextOrg = value || ''
  if (nextOrg === form.organization) return
  form.organization = nextOrg
  form.contact = ''
  form.deal = ''
  contactOptions.value = []
  dealOptions.value = []
  if (nextOrg) {
    loadOrganizationOptions(nextOrg)
  } else {
    loadingOrgOptions.value = false
    orgOptionsSeq++
  }
}

async function loadOrganizationOptions(orgName) {
  const seq = ++orgOptionsSeq
  loadingOrgOptions.value = true
  try {
    const [contacts, deals] = await Promise.all([
      call('wekona_china.crm_customer360.api.contact_options', {
        organization: orgName,
      }),
      call('wekona_china.crm_customer360.api.deal_options', {
        organization: orgName,
      }),
    ])
    if (seq !== orgOptionsSeq) return
    contactOptions.value = Array.isArray(contacts) ? contacts : []
    dealOptions.value = Array.isArray(deals) ? deals : []
  } catch (error) {
    if (seq !== orgOptionsSeq) return
    contactOptions.value = []
    dealOptions.value = []
    toast.error(__('加载客户关联选项失败：{0}', [extractErrorMessage(error)]))
  } finally {
    if (seq === orgOptionsSeq) {
      loadingOrgOptions.value = false
    }
  }
}

async function submitCreate() {
  formError.value = ''
  if (!form.organization) {
    formError.value = __('请选择客户')
    return
  }
  if (!form.follow_up_type) {
    formError.value = __('请选择跟进方式')
    return
  }
  if (!form.content.trim()) {
    formError.value = __('请填写沟通内容')
    return
  }
  if (form.next_follow_up_date && form.next_follow_up_date < todayDate.value) {
    formError.value = __('下次跟进日期不能早于今天')
    return
  }

  submitting.value = true
  try {
    await call('wekona_china.crm_customer360.api.create_follow_up', {
      organization: form.organization,
      follow_up_type: form.follow_up_type,
      content: form.content.trim(),
      contact: form.contact || null,
      deal: form.deal || null,
      occurred_at: formatDateTimeForFrappe(form.occurred_at) || null,
      next_follow_up_date: form.next_follow_up_date || null,
      next_follow_up_note: form.next_follow_up_note.trim() || null,
    })
    toast.success(__('拜访记录已保存'))
    showCreateModal.value = false
    resetCreateForm()
    load()
  } catch (error) {
    formError.value = extractErrorMessage(error)
  } finally {
    submitting.value = false
  }
}

function contactOptionLabel(contact) {
  const label = contact.full_name || contact.name
  return contact.mobile_no ? `${label} (${contact.mobile_no})` : label
}

function dealOptionLabel(deal) {
  return deal.status ? `${deal.name} · ${__(deal.status)}` : deal.name
}

function extractErrorMessage(error) {
  if (error?.messages?.length) return error.messages[0]
  return error?.message || __('请稍后重试')
}

function formatAt(value) {
  if (!value) return ''
  return String(value).replace('T', ' ').slice(0, 16)
}

function kindClass(value) {
  return (
    {
      电话: 'bg-surface-blue-2 text-ink-blue-7',
      拜访: 'bg-surface-green-2 text-ink-green-7',
      微信: 'bg-surface-amber-2 text-ink-amber-7',
      邮件: 'bg-surface-gray-2 text-ink-gray-7',
      会议: 'bg-surface-purple-2 text-ink-purple-7',
      通话: 'bg-surface-red-2 text-ink-red-7',
    }[value] || 'bg-surface-gray-2 text-ink-gray-7'
  )
}

onMounted(load)
</script>
