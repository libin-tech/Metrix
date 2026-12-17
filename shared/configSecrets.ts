export const secretMask = '********'
export const secretFields = ['apiKey', 'webhookUrl', 'secret'] as const
export type SecretField = (typeof secretFields)[number]
export const secretKinds = ['aiModel', 'marketData', 'newsSource', 'notification'] as const
export type SecretKind = (typeof secretKinds)[number]
