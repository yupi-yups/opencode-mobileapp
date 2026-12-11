package io.github.beppe2880.opencodemobile.feature.chat

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Reply
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.beppe2880.opencodemobile.core.ui.platform.OcBackHandler
import io.github.beppe2880.opencodemobile.core.ui.theme.OcSpacing
import io.github.beppe2880.opencodemobile.core.ui.theme.OcTheme

/** The messages the person sent in this chat, newest first. */
internal fun sentMessages(items: List<ChatItem>): List<ChatItem.User> =
    items.filterIsInstance<ChatItem.User>().filter { it.text.isNotBlank() || it.attachments > 0 }.asReversed()

/**
 * A thin strip on the right edge of the chat: swiping from it toward the left opens the history
 * of sent messages. It takes the drag before the chat's own swipes (switching sessions).
 */
@Composable
internal fun MessageHistoryEdge(onOpen: () -> Unit, modifier: Modifier = Modifier) {
    Box(
        modifier
            .fillMaxHeight()
            .width(EDGE_WIDTH)
            .testTag("chat_history_edge")
            .pointerInput(onOpen) {
                val openAfter = OPEN_DRAG.toPx()
                var pulled = 0f
                detectHorizontalDragGestures(
                    onDragStart = { pulled = 0f },
                    onHorizontalDrag = { change, delta ->
                        change.consume()
                        pulled -= delta
                        if (pulled > openAfter) {
                            pulled = Float.NEGATIVE_INFINITY
                            onOpen()
                        }
                    },
                )
            },
    )
}

/**
 * The side panel with the person's sent messages: the latest [RECENT] first, all of them behind
 * "•••". Tapping one scrolls the chat to it; the arrow puts its text in the message box; a long
 * press copies it.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun MessageHistoryPanel(
    open: Boolean,
    messages: List<ChatItem.User>,
    onClose: () -> Unit,
    onJump: (ChatItem.User) -> Unit,
    onReuse: (ChatItem.User) -> Unit,
    onCopy: (String) -> Unit,
) {
    val c = OcTheme.colors
    var showAll by remember(open) { mutableStateOf(false) }
    OcBackHandler(enabled = open, onBack = onClose)
    AnimatedVisibility(visible = open, enter = fadeIn(), exit = fadeOut()) {
        Box(
            Modifier
                .fillMaxSize()
                .background(c.scrim)
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = onClose),
        )
    }
    AnimatedVisibility(
        visible = open,
        enter = slideInHorizontally { it },
        exit = slideOutHorizontally { it },
        modifier = Modifier.fillMaxSize(),
    ) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterEnd) {
            Column(
                Modifier
                    .fillMaxHeight()
                    .fillMaxWidth(0.86f)
                    .widthIn(max = 380.dp)
                    .background(c.layer01, RoundedCornerShape(topStart = 16.dp, bottomStart = 16.dp))
                    // Swallow taps so they do not reach the scrim behind.
                    .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                    .windowInsetsPadding(WindowInsets.safeDrawing)
                    .testTag("chat_history_panel"),
            ) {
                Row(
                    Modifier.fillMaxWidth().padding(start = OcSpacing.lg, end = OcSpacing.xs, top = OcSpacing.sm, bottom = OcSpacing.sm),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "Tus mensajes",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = c.textBase,
                        modifier = Modifier.weight(1f),
                    )
                    Text("${messages.size}", style = MaterialTheme.typography.labelMedium, color = c.textMuted)
                    IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, "Cerrar", tint = c.iconBase) }
                }
                HorizontalDivider(color = c.borderMuted)
                if (messages.isEmpty()) {
                    Text(
                        "Aún no has enviado mensajes en esta conversación.",
                        color = c.textMuted,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(OcSpacing.lg),
                    )
                }
                val shown = if (showAll) messages else messages.take(RECENT)
                LazyColumn(Modifier.fillMaxWidth().weight(1f)) {
                    itemsIndexed(shown, key = { _, it -> it.key }) { index, message ->
                        HistoryRow(
                            number = messages.size - index,
                            message = message,
                            onJump = { onJump(message) },
                            onReuse = { onReuse(message) },
                            onCopy = { onCopy(message.text) },
                        )
                        HorizontalDivider(color = c.borderMuted, modifier = Modifier.padding(start = OcSpacing.lg))
                    }
                    if (!showAll && messages.size > RECENT) {
                        item(key = "more") {
                            Text(
                                "•••   Ver todos (${messages.size})",
                                color = c.textAccent,
                                style = MaterialTheme.typography.labelLarge,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { showAll = true }
                                    .padding(horizontal = OcSpacing.lg, vertical = OcSpacing.md)
                                    .testTag("chat_history_more"),
                            )
                        }
                    }
                }
                Text(
                    "Toca para ir al mensaje · mantén para copiar",
                    color = c.textFaint,
                    style = MaterialTheme.typography.labelSmall,
                    modifier = Modifier.padding(OcSpacing.lg),
                )
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun HistoryRow(
    number: Int,
    message: ChatItem.User,
    onJump: () -> Unit,
    onReuse: () -> Unit,
    onCopy: () -> Unit,
) {
    val c = OcTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .combinedClickable(onClick = onJump, onLongClick = onCopy)
            .padding(start = OcSpacing.lg, end = OcSpacing.xs, top = OcSpacing.sm, bottom = OcSpacing.sm),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            "$number",
            color = c.textFaint,
            style = MaterialTheme.typography.labelSmall,
            modifier = Modifier.width(28.dp),
        )
        Column(Modifier.weight(1f)) {
            Text(
                message.text.ifBlank { "(adjunto)" }.trim(),
                color = c.textBase,
                style = MaterialTheme.typography.bodyMedium,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )
            if (message.attachments > 0) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = OcSpacing.xxs)) {
                    Icon(Icons.Outlined.Image, null, tint = c.iconMuted, modifier = Modifier.size(14.dp))
                    Text(
                        " ${message.attachments}",
                        color = c.textMuted,
                        style = MaterialTheme.typography.labelSmall,
                    )
                }
            }
        }
        if (message.text.isNotBlank()) {
            IconButton(onClick = onReuse) {
                Icon(Icons.AutoMirrored.Outlined.Reply, "Usar en el chat", tint = c.iconMuted)
            }
        }
    }
}

private const val RECENT = 5
private val EDGE_WIDTH = 20.dp
private val OPEN_DRAG = 40.dp
