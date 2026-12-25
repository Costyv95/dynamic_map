"""Base class for the Dynamic Map HTTP views."""
import logging

from homeassistant.components.http import HomeAssistantView

from .const import CONF_HOUSE_WRITERS, DATA_DIR, DOMAIN

_LOGGER = logging.getLogger(__name__)


class DynamicMapView(HomeAssistantView):
    """Base class: authenticated view with shared helpers."""

    requires_auth = True

    def __init__(self, hass):
        self.hass = hass

    @property
    def data_dir(self):
        return self.hass.config.path(DATA_DIR)

    @property
    def house(self):
        return self.hass.data[DOMAIN]["house"]

    def error(self, message, status=400):
        return self.json({"success": False, "error": message}, status_code=status)

    def forbidden_unless_writer(self, request):
        """An error response unless the caller is an admin or one of `house_writers`, else None."""
        user = request.get("hass_user")
        if user is None or not (user.is_admin or user.id in self.hass.data[DOMAIN][CONF_HOUSE_WRITERS]):
            return self.error("Only who may edit the house can do this.", status=403)
        return None

