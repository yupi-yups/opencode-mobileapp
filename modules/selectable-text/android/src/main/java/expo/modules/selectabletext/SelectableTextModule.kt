package expo.modules.selectabletext

import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Agrega "Citar" al menú que Android muestra al seleccionar texto en una respuesta.
// Al tocarlo, envía el texto seleccionado a la app (evento onQuote).
class SelectableTextModule : Module() {
  private val quoteId = 0x51A7E

  override fun definition() = ModuleDefinition {
    Name("SelectableText")
    Events("onQuote")

    AsyncFunction("attach") { viewTag: Int, label: String ->
      val view = appContext.findView<View>(viewTag) ?: return@AsyncFunction false
      val tv = findTextView(view) ?: return@AsyncFunction false
      tv.customSelectionActionModeCallback = object : ActionMode.Callback {
        override fun onCreateActionMode(mode: ActionMode, menu: Menu): Boolean {
          if (menu.findItem(quoteId) == null) menu.add(Menu.NONE, quoteId, 1, label)
          return true
        }

        override fun onPrepareActionMode(mode: ActionMode, menu: Menu): Boolean = false

        override fun onActionItemClicked(mode: ActionMode, item: MenuItem): Boolean {
          if (item.itemId != quoteId) return false
          val text = tv.text ?: return false
          val a = maxOf(0, minOf(tv.selectionStart, tv.selectionEnd))
          val b = minOf(text.length, maxOf(tv.selectionStart, tv.selectionEnd))
          if (b > a) sendEvent("onQuote", mapOf("text" to text.subSequence(a, b).toString(), "viewTag" to viewTag))
          mode.finish()
          return true
        }

        override fun onDestroyActionMode(mode: ActionMode) {}
      }
      true
    }.runOnQueue(Queues.MAIN)
  }

  private fun findTextView(v: View): TextView? {
    if (v is TextView) return v
    if (v is ViewGroup) {
      for (i in 0 until v.childCount) findTextView(v.getChildAt(i))?.let { return it }
    }
    return null
  }
}
