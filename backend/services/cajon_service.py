"""
-------------------------------------------------------------
🌌 SEASONS CLUB - CAJÓN MONEDERO SERVICE
-------------------------------------------------------------
  @file        cajon_service.py
  @description Envía el comando ESC/POS de apertura de cajón
               monedero (registradora) a la impresora térmica.
  @command     \x1B\x70\x00\x19\xFA  (ESC p 0 25 250)
-------------------------------------------------------------
"""

import logging
import os
import subprocess

logger = logging.getLogger(__name__)

# Comando ESC/POS estándar para apertura de cajón monedero
# \x1B\x70\x00\x19\xFA = ESC p 0 25 250 (pin 2, 100ms)
COMANDO_APERTURA = b'\x1B\x70\x00\x19\xFA'


def abrir_cajon() -> dict:
    """
    Envía el comando de apertura del cajón monedero a la impresora
    térmica conectada al sistema.

    Estrategias de envío (en orden de prioridad):
      1. Escritura directa a dispositivo (/dev/usb/lp*, /dev/lp*)
      2. Comando `lp` con modo raw (CUPS)
      3. Comando `lpr` con modo raw
      4. win32print (Windows) — si pywin32 está instalado
      5. Modo simulación (ninguna impresora detectada)

    Returns:
        dict: {"status": "success"|"warning", "message": str}
    """
    # --- Estrategia 1: Escritura directa a dispositivo ---
    dispositivos = [
        '/dev/usb/lp0',
        '/dev/usb/lp1',
        '/dev/usb/lp2',
        '/dev/lp0',
        '/dev/lp1',
        '/dev/parport0',
    ]

    for dispositivo in dispositivos:
        if os.path.exists(dispositivo):
            try:
                with open(dispositivo, 'wb') as f:
                    f.write(COMANDO_APERTURA)
                logger.info('Cajón abierto vía escritura directa a %s', dispositivo)
                return {
                    "status": "success",
                    "message": "Cajón abierto correctamente",
                    "via": dispositivo,
                }
            except PermissionError:
                logger.warning('Sin permisos para escribir en %s', dispositivo)
            except Exception as e:
                logger.warning('Error al escribir en %s: %s', dispositivo, e)

    # --- Estrategia 2: lp (CUPS) en modo raw ---
    try:
        resultado = subprocess.run(
            ['lp', '-o', 'raw'],
            input=COMANDO_APERTURA,
            capture_output=True,
            timeout=5,
        )
        if resultado.returncode == 0:
            logger.info('Cajón abierto vía lp (CUPS)')
            return {"status": "success", "message": "Cajón abierto correctamente", "via": "lp"}
    except FileNotFoundError:
        pass
    except subprocess.TimeoutExpired:
        logger.warning('Timeout al ejecutar lp')
    except Exception as e:
        logger.warning('Error con lp: %s', e)

    # --- Estrategia 3: lpr en modo raw ---
    try:
        resultado = subprocess.run(
            ['lpr', '-o', 'raw'],
            input=COMANDO_APERTURA,
            capture_output=True,
            timeout=5,
        )
        if resultado.returncode == 0:
            logger.info('Cajón abierto vía lpr')
            return {"status": "success", "message": "Cajón abierto correctamente", "via": "lpr"}
    except FileNotFoundError:
        pass
    except subprocess.TimeoutExpired:
        logger.warning('Timeout al ejecutar lpr')
    except Exception as e:
        logger.warning('Error con lpr: %s', e)

    # --- Estrategia 4: win32print (Windows) ---
    try:
        import win32print  # type: ignore
        printer_name = win32print.GetDefaultPrinter()
        hprinter = win32print.OpenPrinter(printer_name)
        try:
            win32print.StartDocPrinter(hprinter, 1, ("Cajon", None, "RAW"))
            win32print.StartPagePrinter(hprinter)
            win32print.WritePrinter(hprinter, COMANDO_APERTURA)
            win32print.EndPagePrinter(hprinter)
            win32print.EndDocPrinter(hprinter)
            logger.info('Cajón abierto vía win32print en %s', printer_name)
            return {
                "status": "success",
                "message": "Cajón abierto correctamente",
                "via": f"win32print:{printer_name}",
            }
        finally:
            win32print.ClosePrinter(hprinter)
    except ImportError:
        pass
    except Exception as e:
        logger.warning('Error con win32print: %s', e)

    # --- Estrategia 5: Modo simulación (desarrollo sin impresora) ---
    logger.info('Cajón abierto en modo simulación (sin impresora detectada)')
    return {
        "status": "success",
        "message": "Cajón abierto (simulado — sin impresora física)",
        "via": "simulacion",
    }
