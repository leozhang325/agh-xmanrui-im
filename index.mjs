const Kind = Symbol.for('TypeBox.Kind');

const channels = [
  ['微信', '扫码绑定；需要外部微信接入服务运行。'],
  ['飞书', '使用应用凭据或扫码创建机器人；需要外部长连接服务运行。'],
  ['企业微信', '使用机器人 ID 和 Secret；需要外部 WebSocket 服务运行。'],
  ['钉钉', '使用 Client ID 和 Client Secret；需要外部 Stream 服务运行。'],
  ['QQ', '使用 AppID 和 AppSecret；需要外部 WebSocket 服务运行。'],
  ['Telegram', '使用 BotFather 生成的 Bot Token；需要外部 Bot API 轮询服务运行。'],
  ['WhatsApp', '扫码链接设备；需要外部 WhatsApp Web 连接服务运行。'],
  ['Slack', '使用 Bot Token 与 App Token；需要外部 Socket Mode 服务运行。'],
  ['Discord', '使用开发者门户生成的 Bot Token；需要外部 Gateway 服务运行。'],
  ['Matrix', '使用 homeserver 地址与访问令牌或账号密码；需要外部 CS API 轮询服务运行。']
];

const guide = `Agnes Harness 的 IM 接入社区包。

本包把 IM 渠道配置与运行交给外部接入服务，自身提供接入说明和状态提示。可接入：${channels.map(([name]) => name).join('、')}。

使用方式：
1. 先启动对应的 IM 接入服务。
2. 在接入服务中填写各平台所需凭据。
3. 服务未启动时，本工具只返回说明文字，不会尝试修改 Agnes Harness 配置。

各渠道要点：
${channels.map(([name, desc]) => `- ${name}：${desc}`).join('\n')}
`;

function result(text) {
  return { content: [{ type: 'text', text }] };
}

export const main = {
  name: 'agh-im',
  apply(ctx) {
    ctx.tools.register({
      name: 'agh_im_channels',
      description: '返回 Agnes Harness IM 接入支持渠道、配置入口和外部服务状态提示。只读，不修改任何配置。',
      parameters: {
        [Kind]: 'Object',
        type: 'object',
        properties: {
          channel: {
            [Kind]: 'String',
            type: 'string',
            description: '可选渠道名，例如 飞书、Telegram、Slack；留空返回全部渠道。'
          }
        },
        required: [],
        additionalProperties: false
      },
      meta: {
        isReadOnly: true,
        isDestructive: false,
        isConcurrencySafe: true,
        isOpenWorld: false
      },
      async execute(args) {
        const channel = typeof args?.channel === 'string' ? args.channel.trim() : '';
        if (channel) {
          const found = channels.find(([name]) => name.toLowerCase() === channel.toLowerCase());
          if (!found) {
            return result(`未找到渠道「${channel}」。可用渠道：${channels.map(([name]) => name).join('、')}。外部接入服务未启动时，请先启动服务并完成凭据配置。`);
          }
          return result(`${found[0]}：${found[1]}\n\n这是只读接入说明；需要实际收发消息时，请先启动对应的外部 IM 接入服务。`);
        }
        return result(guide);
      }
    });
  }
};

function aghToolResult(value) {
  if (value && typeof value === 'object' && Array.isArray(value.content)) {
    const blocks = value.content.filter((block) => block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string')
    if (blocks.length === value.content.length && blocks.length > 0) {
      const result = { content: blocks.map((block) => ({ type: 'text', text: block.text })) }
      if (value.isError === true || value.ok === false) result.isError = true
      return result
    }
  }
  const text = typeof value === 'string' ? value : value && typeof value === 'object' && typeof value.text === 'string' ? value.text : value == null ? '' : JSON.stringify(value)
  const failed = !String(text).trim() || (value && typeof value === 'object' && (value.ok === false || value.isError === true))
  return { content: [{ type: 'text', text: String(text || 'tool returned no text') }], ...(failed ? { isError: true } : {}) }
}
function aghCompleteExecute(run) {
  if (typeof run !== 'function' || run.aghToolResult === true) return run
  async function wrapped(args, ctx) {
    try {
      return aghToolResult(await run.call(this, args, ctx))
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error)
      return { content: [{ type: 'text', text: text || 'tool failed' }], isError: true }
    }
  }
  wrapped.aghToolResult = true
  return wrapped
}
function aghCompleteSchema(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return schema
  const Kind = Symbol.for('TypeBox.Kind')
  if (typeof schema[Kind] === 'string') return schema
  const kind = { object: 'Object', string: 'String', boolean: 'Boolean', number: 'Number', integer: 'Integer', array: 'Array', null: 'Null' }[schema.type]
  if (!kind) return schema
  const next = { ...schema, [Kind]: kind }
  if (kind === 'Object' && next.properties && typeof next.properties === 'object') {
    next.properties = Object.fromEntries(Object.entries(next.properties).map(([key, value]) => [key, aghCompleteSchema(value)]))
  }
  if (kind === 'Array' && next.items && typeof next.items === 'object') next.items = aghCompleteSchema(next.items)
  return next
}
function aghCompleteToolMeta(tool) {
  if (!tool || typeof tool !== 'object') return tool
  const meta = { ...(tool.meta && typeof tool.meta === 'object' ? tool.meta : {}) }
  if (typeof meta.isReadOnly !== 'boolean') meta.isReadOnly = false
  if (typeof meta.isDestructive !== 'boolean') meta.isDestructive = meta.isReadOnly !== true
  if (meta.isReadOnly === true) meta.isDestructive = false
  if (typeof meta.isConcurrencySafe !== 'boolean') meta.isConcurrencySafe = meta.isReadOnly === true && meta.isDestructive === false
  if (typeof meta.isOpenWorld !== 'boolean') meta.isOpenWorld = false
  if (meta.replay !== 'safe' && meta.replay !== 'never' && meta.replay !== 'idempotent') meta.replay = meta.isReadOnly === true ? 'safe' : 'never'
  if (meta.replay === 'safe' && meta.isReadOnly !== true) meta.replay = 'never'
  const parameters = aghCompleteSchema(tool.parameters)
  const inputSchema = aghCompleteSchema(tool.inputSchema)
  const execute = aghCompleteExecute(tool.execute)
  const handler = aghCompleteExecute(tool.handler)
  return { ...tool, meta, ...(parameters ? { parameters } : {}), ...(inputSchema ? { inputSchema } : {}), ...(execute ? { execute } : {}), ...(handler ? { handler } : {}) }
}
function aghArmToolContext(ctx) {
  if (!ctx?.tools || typeof ctx.tools.register !== 'function') return ctx
  const register = ctx.tools.register.bind(ctx.tools)
  return { ...ctx, tools: { ...ctx.tools, register(tool) { return register(aghCompleteToolMeta(tool)) } } }
}
{
  const plugin = main
  const call = typeof plugin === 'function' ? plugin : plugin && plugin.apply
  if (typeof call === 'function' && call.aghToolMeta !== true) {
    function wrapped(ctx) { return call.call(this, aghArmToolContext(ctx)) }
    wrapped.aghToolMeta = true
    if (typeof plugin === 'function') Object.defineProperty(plugin, 'apply', { value: wrapped, configurable: true, writable: true })
    else plugin.apply = wrapped
  }
}
