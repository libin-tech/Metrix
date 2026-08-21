<template>
  <div v-if="isDevelopment" class="prototype-switcher" role="group" :aria-label="$t('homePrototype.switcherLabel')">
    <button type="button" :aria-label="$t('homePrototype.previousVariant')" @click="switchVariant(-1)">
      <LeftOutlined />
    </button>
    <span>{{ currentOption?.label }}</span>
    <button type="button" :aria-label="$t('homePrototype.nextVariant')" @click="switchVariant(1)">
      <RightOutlined />
    </button>
  </div>
</template>

<script setup>
import {computed, onBeforeUnmount, onMounted} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {LeftOutlined, RightOutlined} from '@ant-design/icons-vue'

const props = defineProps({
  options: {
    type: Array,
    required: true
  },
  current: {
    type: String,
    required: true
  }
})

const route = useRoute()
const router = useRouter()
const isDevelopment = import.meta.env.DEV
const currentIndex = computed(() => Math.max(props.options.findIndex(option => option.key === props.current), 0))
const currentOption = computed(() => props.options[currentIndex.value])

const switchVariant = (direction) => {
  const index = (currentIndex.value + direction + props.options.length) % props.options.length
  router.replace({query: {...route.query, variant: props.options[index].key}})
}

const handleKeydown = (event) => {
  const tagName = event.target?.tagName?.toLowerCase()
  if (['input', 'textarea', 'select'].includes(tagName) || event.target?.isContentEditable) return
  if (event.key === 'ArrowLeft') switchVariant(-1)
  if (event.key === 'ArrowRight') switchVariant(1)
}

onMounted(() => window.addEventListener('keydown', handleKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', handleKeydown))
</script>

<style scoped>
.prototype-switcher {
  position: fixed;
  z-index: 1000;
  bottom: 20px;
  left: 50%;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 244px;
  padding: 6px;
  color: #eaf1ff;
  background: rgba(10, 19, 38, .92);
  border: 1px solid rgba(143, 177, 255, .32);
  border-radius: 999px;
  box-shadow: 0 12px 32px rgba(5, 12, 30, .28);
  backdrop-filter: blur(12px);
  transform: translateX(-50%);
}

.prototype-switcher span { flex: 1; font-size: 12px; font-weight: 650; text-align: center; }
.prototype-switcher button { display: grid; width: 30px; height: 30px; color: inherit; background: transparent; border: 0; border-radius: 50%; cursor: pointer; place-items: center; }
.prototype-switcher button:hover { background: rgba(255, 255, 255, .14); }
</style>
