[zentao-api](../index.md) / ObjectProp

# Type Alias: ObjectProp

> **ObjectProp** = `object`

禅道对象的字段定义。

## Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-description"></a> `description?` | `string` | 描述 |
| <a id="property-enumvalues"></a> `enumValues?` | `unknown`[] | 源码定义的标准枚举值，保留数字、字符串和布尔值的区别。 |
| <a id="property-example"></a> `example?` | `unknown` | 示例 |
| <a id="property-label"></a> `label` | `string` | 标签 |
| <a id="property-objectprops"></a> `objectProps?` | `Record`\<`string`, `ObjectProp`\> | 对象 |
| <a id="property-texttype"></a> `textType?` | `"plain"` \| `"html"` \| `"markdown"` | 文本格式。html 也用于标记支持 HTML 写入的混合格式正文。 |
| <a id="property-type"></a> `type?` | `"text"` \| `"number"` \| `"array"` \| `"object"` \| `"enum"` \| `"any"` | 字段的业务类型。number 包含接口以十进制字符串返回的数值，混合类型见 description。 |
| <a id="property-visibility"></a> `visibility?` | `2` \| `1` \| `3` | 展示优先级。1 为标识、名称、状态等核心信息，2 为默认列表和详情常用字段，3 为辅助字段。 |
