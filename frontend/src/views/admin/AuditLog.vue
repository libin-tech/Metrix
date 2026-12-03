<template>
  <div class="page-container">
    <div class="page-header">
      <h3 class="page-title"><FileTextOutlined /> {{ $t('menu.auditLog') }}</h3>
    </div>

    <div class="table-container">
      <div class="toolbar">
        <a-space>
          <a-input
            v-model:value="filters.action"
            :placeholder="$t('auditLog.action')"
            style="width: 160px;"
            allow-clear
            @press-enter="loadData"
          />
          <a-range-picker
            v-model:value="dateRange"
            show-time
            format="YYYY-MM-DD HH:mm"
            :placeholder="[$t('auditLog.startTime'), $t('auditLog.endTime')]"
            style="width: 340px;"
          />
          <a-button type="primary" size="small" :loading="loading" @click="loadData">
            <ReloadOutlined /> {{ $t('auditLog.search') }}
          </a-button>
        </a-space>
      </div>

      <a-table
        :dataSource="logs"
        :columns="columns"
        row-key="id"
        :loading="loading"
        :pagination="{ current: page, pageSize: size, total, showSizeChanger: true, showTotal: count => $t('auditLog.total', {count}) }"
        @change="handleTableChange"
        :locale="{ emptyText: $t('auditLog.empty') }"
        size="small"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'action'">
            <a-tag :color="actionColor(record.action)">{{ record.action }}</a-tag>
          </template>
          <template v-if="column.key === 'createTime'">
            {{ dayjs(record.createTime).format('YYYY-MM-DD HH:mm:ss') }}
          </template>
          <template v-if="column.key === 'detail'">
            <a-typography-text
              :content="record.detail || '-'"
              :ellipsis="{ tooltip: true }"
              style="max-width: 200px;"
            />
          </template>
        </template>
      </a-table>
    </div>
  </div>
</template>

<script setup>
import {computed, onMounted, reactive, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import dayjs from 'dayjs'
import {message} from 'ant-design-vue'
import {FileTextOutlined, ReloadOutlined} from '@ant-design/icons-vue'
import {getAuditLogs} from '../../api'

const {t} = useI18n()
const loading = ref(false)
const logs = ref([])
const page = ref(1)
const size = ref(20)
const total = ref(0)
const dateRange = ref([])

const filters = reactive({
  userId: null,
  action: '',
  startTime: '',
  endTime: ''
})

const columns = computed(() => [
  { title: t('auditLog.id'), dataIndex: 'id', key: 'id', width: 70 },
  { title: t('auditLog.user'), dataIndex: 'username', key: 'username', width: 100 },
  { title: t('auditLog.operation'), dataIndex: 'action', key: 'action', width: 120 },
  { title: t('auditLog.resourceType'), dataIndex: 'resourceType', key: 'resourceType', width: 100 },
  { title: t('auditLog.resourceId'), dataIndex: 'resourceId', key: 'resourceId', width: 80 },
  { title: t('auditLog.detail'), dataIndex: 'detail', key: 'detail' },
  { title: t('auditLog.ip'), dataIndex: 'ipAddress', key: 'ipAddress', width: 130 },
  { title: t('auditLog.time'), dataIndex: 'createTime', key: 'createTime', width: 170 }
])

const actionColor = (action) => {
  const map = {
    '创建': 'green', '新增': 'green', '添加': 'green',
    '更新': 'blue', '编辑': 'blue', '修改': 'blue',
    '删除': 'red', '移除': 'red',
    '冻结': 'orange', '解冻': 'cyan',
    '登录': 'purple', '登录失败': 'magenta', '退出': 'default'
  }
  for (const [key, color] of Object.entries(map)) {
    if (action && action.includes(key)) return color
  }
  return 'default'
}

const handleTableChange = (pag) => {
  page.value = pag.current
  size.value = pag.pageSize
  loadData()
}

const loadData = async () => {
  loading.value = true
  try {
    if (dateRange.value && dateRange.value.length === 2) {
      filters.startTime = dateRange.value[0].format('YYYY-MM-DD HH:mm:ss')
      filters.endTime = dateRange.value[1].format('YYYY-MM-DD HH:mm:ss')
    } else {
      filters.startTime = ''
      filters.endTime = ''
    }
    const res = await getAuditLogs(
      page.value, size.value,
      filters.userId || undefined,
      filters.action || undefined,
      filters.startTime || undefined,
      filters.endTime || undefined
    )
    logs.value = res.data?.records || []
    total.value = res.data?.total || 0
  } catch {
    message.error(t('auditLog.loadFailed'))
  } finally {
    loading.value = false
  }
}

onMounted(() => loadData())
</script>

<style scoped>
.toolbar {
  margin-bottom: 8px; display: flex; align-items: center;
}
</style>
